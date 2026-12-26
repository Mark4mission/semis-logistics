/* 보안검색 현황(라우트 scr-status) — CARES 실시간 읽기 전용. 요약 띠 · 확인할 일 · 오늘 근무 · 검색 라인 배치 · 검색 환경 · 최근 고장 · 점검 기록 · 일일점검 이행.
   대시보드 띠도 여기서 만든다: 메인은 검색 환경(dashHTML), 화물보안 대시보드는 검색 라인 · 오늘 점검 · 장비 고장(opsHTML). */
"use strict";

(() => {
  const { $, $$, esc, ui, icon } = SeMIS;
  const C = () => window.SemisCares;
  const MOD = "scr-status";
  const TITLE = "보안검색 현황";
  const DAYS = 28;
  /* 정기점검 주기(일) — 넘기면 경과로 본다 */
  const CYCLE = { weekly: 7, monthly: 31 };
  const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
  const route = () => (location.hash.replace(/^#\//, "") || "dashboard");
  const fmtN = (v, dec) => v == null ? "-" : Number(v).toLocaleString("ko-KR", { minimumFractionDigits: dec, maximumFractionDigits: dec });

  /* ── 공통 조각 ── */
  function metaText(s) {
    if (s.loading && !s.ts) return "CARES 불러오는 중";
    if (s.err) return "CARES 연동 불가";
    return s.ts ? "CARES · " + C().hm(s.ts) + " 갱신" : "CARES";
  }
  const LV = { safe: ["결로 위험 낮음", "green"], watch: ["결로 주의", "amber"], danger: ["결로 발생 조건", "red"], unknown: ["판정 불가", "gray"] };
  const dot = (state) => `<i class="st-dot" data-state="${esc(state)}" aria-hidden="true"></i>`;
  function todayInsp(idx, u) {
    const o = idx[u.id];
    const logs = o && o.days[C().todayKey()];
    return logs && logs.length ? logs.slice().sort((a, b) => a.inspectedAtMs - b.inspectedAtMs)[0] : null;
  }
  function summary(s) {
    const K = C();
    const us = K.units();
    const idx = K.inspIndex();
    const xr = us.filter(u => u.kind === "xray"), etd = us.filter(u => u.kind === "etd");
    const done = us.filter(u => todayInsp(idx, u));
    const active = K.state.repairs.filter(r => K.repairStatus(r) !== "resolved");
    const env = K.envOn(), rows = env ? K.sensorRows() : [];   // 센서 기록이 끊겨 있으면 환경 칸은 모두 뺀다(cares.js envOn)
    const over = rows.reduce((n, r) => n + r.over.length, 0);
    const lastIns = K.allInspections().filter(r => r.type === "daily" && K.dayKey(r.inspectedAtMs) === K.todayKey())
      .sort((a, b) => b.inspectedAtMs - a.inspectedAtMs)[0] || null;
    const year = K.todayKey().slice(0, 4);
    const yearN = K.state.repairs.filter(r => r.reportedAtMs && K.dayKey(r.reportedAtMs).slice(0, 4) === year).length;
    return { us, idx, xr, etd, done, active, env, rows, over, lastIns, yearN };
  }
  const placeOf = (u) => {
    if (u.kind === "etd" && u.lane) return "X-ray " + u.lane + "호기";
    return u.location || "위치 미지정";
  };
  function etdPlaces(etd) {
    const c = {};
    etd.forEach(u => { const k = u.lane ? "배치" : (u.location || "기타"); c[k] = (c[k] || 0) + 1; });
    return Object.keys(c).sort((a, b) => (b === "배치") - (a === "배치") || (a === "예비") - (b === "예비")).map(k => k + " " + c[k]).join(" · ");
  }

  /* ── 요약 띠 ── */
  function statsHTML(m) {
    const K = C();
    const xrOk = m.xr.filter(u => u.state === "ok").length, etOk = m.etd.filter(u => u.state === "ok").length;
    return ui.stats([
      { label: "X-ray 가동", value: m.xr.length ? xrOk + "/" + m.xr.length : "-", sub: "정상 / 전체", tone: m.xr.length && xrOk < m.xr.length ? "bad" : "ok" },
      { label: "ETD 가동", value: m.etd.length ? etOk + "/" + m.etd.length : "-", sub: etdPlaces(m.etd) || "", tone: m.etd.length && etOk < m.etd.length ? "bad" : "ok" },
      { label: "오늘 일일점검", value: m.us.length ? m.done.length + "/" + m.us.length : "-",
        sub: m.lastIns ? "최근 " + K.hm(m.lastIns.inspectedAtMs) + " · " + (m.lastIns.inspector || "") : "기록 없음",
        tone: m.us.length && m.done.length === m.us.length ? "ok" : "muted" },
      { label: "진행 중 고장", value: m.active.length, sub: "올해 신고 " + m.yearN + "건", tone: m.active.length ? "bad" : "ok" }
    ].concat(m.env ? [{ label: "환경 기준 초과", value: m.over, sub: m.rows.filter(r => r.over.length).map(r => r.name).join(" · ") || "모든 지점 기준 이내", tone: m.over ? "warn" : "ok" }] : []));
  }

  /* ── 확인할 일 — 화면 여러 칸에 흩어진 '지금 손이 가야 하는 것'을 한 줄씩. 급한 순: 고장 → 센서 · 환경 → 결로 → 점검.
     고장 · 수리 중인 장비는 일일점검 대상에서 빼고, 정기점검은 기록이 있는데 주기를 넘긴 장비만(기록 없음은 조회 구간 밖일 수 있어 세지 않음) ── */
  function todoItems(m) {
    const K = C(), out = [];
    const now = Date.now(), today = K.todayKey();
    m.active.slice().sort((a, b) => (a.reportedAtMs || 0) - (b.reportedAtMs || 0)).forEach(r => {
      const u = K.unitById(r.equipmentId), rs = K.repairStatus(r);
      out.push({ k: "fault", tone: "red", tag: "고장", text: (u ? u.label : (r.equipmentName || "장비")) + " · " + (r.symptom || "증상 미기재"),
        sub: K.RS_META[rs].label + " · " + K.fmtDur(now - (r.reportedAtMs || now)) + " 경과", repair: r.id });
    });
    m.rows.filter(r => r.offline).forEach(r => out.push({ k: "off", tone: "gray", tag: "센서", text: r.name + " 센서 오프라인", sub: "" }));
    m.rows.filter(r => !r.offline && r.over.length).forEach(r => out.push({ k: "env", tone: "amber", tag: "환경",
      text: r.name + " " + r.over.map(key => (K.METRICS.find(x => x.key === key) || {}).label || key).join(" · ") + " 기준 초과", sub: K.hm(r.at) + " 수신" }));
    const cond = m.rows.length ? K.condensation(m.rows) : null;
    if (cond && (cond.level === "watch" || cond.level === "danger")) out.push({ k: "cond", tone: cond.level === "danger" ? "red" : "amber", tag: "결로",
      text: LV[cond.level][0] + (cond.margin != null ? " · 여유 " + fmtN(cond.margin, 1) + "℃" : ""), sub: "" });
    const due = m.us.filter(u => !u.active), wait = due.filter(u => !todayInsp(m.idx, u));
    const names = (us) => us.map(u => u.label).join(" · ");
    if (wait.length) out.push({ k: "daily", tone: "blue", tag: "일일점검", text: "오늘 점검 전 " + wait.length + "대" + (wait.length === due.length ? " (전체)" : ""), sub: wait.length === due.length ? "" : names(wait) });
    if (K.has("history")) ["weekly", "monthly"].forEach(t => {
      const late = m.us.filter(u => {
        const r = (m.idx[u.id] || { last: {} }).last[t];
        return !!r && Math.round((K.dayStartMs(today) - K.dayStartMs(K.dayKey(r.inspectedAtMs))) / 86400000) > CYCLE[t];
      });
      if (late.length) out.push({ k: t, tone: "amber", tag: t === "weekly" ? "주간점검" : "월간점검", text: "주기(" + CYCLE[t] + "일) 경과 " + late.length + "대", sub: names(late) });
    });
    return out;
  }
  function todoHTML(m) {
    const its = todoItems(m);
    const row = (it) => {
      const inner = `${ui.chip(it.tag, it.tone)}<span class="scr-td-t">${esc(it.text)}</span>${it.sub ? `<small class="scr-td-s">${esc(it.sub)}</small>` : ""}`;
      return it.repair ? `<li><button type="button" class="scr-td-row" data-td="${esc(it.k)}" data-repair="${esc(it.repair)}">${inner}</button></li>` : `<li><div class="scr-td-row" data-td="${esc(it.k)}">${inner}</div></li>`;
    };
    return `<section class="card scr-todo" aria-label="확인할 일">
      <h2 class="card-title">확인할 일<span class="dc-meta"><b>${its.length}</b>건</span></h2>
      ${its.length ? `<ul class="scr-td">${its.map(row).join("")}</ul>` : `<p class="scr-td-ok">${icon("check", 16)}<span>지금 확인할 일이 없습니다.</span></p>`}
    </section>`;
  }

  /* ── 점검 기록 게시판 — 오늘 기록(일일 · 주간 · 월간, 최근 먼저)과 최근 7일의 불량 · 주의 기록 ── */
  const TYPE_LB = { daily: "일일", weekly: "주간", monthly: "월간" };
  const LOG_DAYS = 7;
  let logTab = "today";
  function logRows() {
    const K = C(), seen = {};
    const all = K.allInspections().concat(K.state.periodic || []).filter(r => r && r.id && r.inspectedAtMs && !seen[r.id] && (seen[r.id] = 1))
      .sort((a, b) => b.inspectedAtMs - a.inspectedAtMs);
    const today = K.todayKey(), from = K.dayStartMs(K.lastDays(LOG_DAYS)[0]);
    return { today: all.filter(r => K.dayKey(r.inspectedAtMs) === today),
      issue: all.filter(r => r.inspectedAtMs >= from && (K.badCount(r) || K.cautionCount(r))) };
  }
  function logHTML() {
    const K = C(), ls = logRows();
    const rs = ls[logTab] || ls.today;
    const res = (r) => {
      const b = K.badCount(r), c = K.cautionCount(r);
      return (b ? ui.chip("불량 " + b, "red") : "") + (c ? (b ? " " : "") + ui.chip("주의 " + c, "amber") : "") || ui.chip("정상", "green");
    };
    const when = (r) => (logTab === "issue" ? K.mdk(K.dayKey(r.inspectedAtMs)) + " " : "") + K.hm(r.inspectedAtMs);
    return `<section class="card scr-log" aria-label="점검 기록">
      <h2 class="card-title">점검 기록<span class="dc-meta scr-log-rng">${logTab === "issue" ? "불량 · 주의 (최근 " + LOG_DAYS + "일)" : "오늘"}</span><span class="spacer"></span>
        <span class="seg" role="group" aria-label="범위">${[["today", "오늘"], ["issue", "불량 · 주의 (" + LOG_DAYS + "일)"]].map(([k, lb]) =>
          `<button type="button" class="seg-btn" data-scr-log="${k}" aria-pressed="${k === logTab}">${lb} <b class="mono">${ls[k].length}</b></button>`).join("")}</span></h2>
      ${rs.length ? `<div class="table-wrap"><table class="tbl scr-log-tbl">
        <thead><tr><th>시각</th><th>장비</th><th>구분</th><th>점검자</th><th>결과</th><th>비고</th></tr></thead>
        <tbody>${rs.map(r => {
          const u = K.unitById(r.equipmentId);
          return `<tr${u ? ` data-unit="${esc(u.id)}" class="is-click"` : ""}><td class="mono">${esc(when(r))}</td><td data-role="title">${esc(u ? u.label : (r.equipmentName || "-"))}</td>
            <td>${esc(TYPE_LB[r.type] || r.type || "-")}</td><td>${esc(r.inspector || "-")}</td><td>${res(r)}</td>
            <td>${r.remark ? esc(r.remark) : '<span class="cell-sub">-</span>'}</td></tr>`;
        }).join("")}</tbody></table></div>`
        : ui.empty(logTab === "issue" ? "최근 " + LOG_DAYS + "일 동안 불량 · 주의 기록이 없습니다." : "오늘 점검 기록이 없습니다.")}
    </section>`;
  }

  /* ── 오늘 근무 (CARES 근무편성표, 2026-12) ──
     CARES 서버 함수가 이 탭의 로그인을 확인하고 오늘 편성표를 준다(내부 직원만 · 이름 포함). 장비 · 점검 묶음과 따로 읽고,
     못 읽어도 이 칸만 '연결 안 됨'. 볼 수 없는 계정(협력업체 · 범위 계정)이면 칸을 그리지 않는다.
     시간대를 누르면 그 시간 배치, 이름을 누르거나 근무자 찾기에 넣으면 그 사람의 하루.
     같은 칸을 '협력사 · 보안요원 › 근무 배치'에서도 쓴다(board) — 최근 편성표의 날짜 · 반을 골라 본다. 어느 화면인지는 자리(#scr-duty-slot)의 data-board 로 안다. */
  let dutyPick = null;   // 고른 항공경비 시간대(null = 지금)
  let dutyWho = "";
  let boardDate = "";    // 근무 배치에서 고른 날짜("" = 오늘, 오늘 편성표가 없으면 가장 최근 것)
  const onBoard = () => { const el = document.getElementById("scr-duty-slot"); return !!el && el.hasAttribute("data-board"); };
  function boardDay() {
    const K = C(), today = K.todayKey();
    if (boardDate) return boardDate;
    const d = K.duty();
    if (d.data && d.data.date === today && !d.data.has) { const x = K.dutyDays().find(y => y.date <= today); if (x) return x.date; }
    return today;
  }
  const dutySrc = (board) => (board ? C().duty(boardDay()) : C().duty());
  const nowHM = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(11, 16);
  const hm1 = (t) => String(t || "").replace(/^0(\d)/, "$1");
  const mdw = (iso) => { const d = new Date(iso + "T00:00:00Z"); return (d.getUTCMonth() + 1) + "." + d.getUTCDate() + " (" + WEEK[d.getUTCDay()] + ")"; };
  const mins = (t) => { const a = String(t).split(":"); return Number(a[0]) * 60 + Number(a[1]); };
  function dutyHead(meta, board) {
    return `<h2 class="card-title">${board ? "근무 배치" : "오늘 근무"}<span class="dc-meta">${meta}</span><span class="spacer"></span>
      <a class="link-btn" href="${esc(C().DUTY_URL)}" target="_blank" rel="noopener">CARES 근무편성표</a></h2>`;
  }
  function dutyWhoHTML(v) {
    if (!dutyWho) return "";
    const K = C(), tl = K.dutyTimeline(v, dutyWho);
    const list = tl.guard.concat(tl.screen).sort((a, b) => mins(a.from) - mins(b.from));
    if (!list.length && !tl.roles.length) return `<p class="dy-none">${esc(dutyWho)} — ${v.date === K.todayKey() ? "오늘" : "이 날"} 편성표에 없습니다.</p>`;
    return `<div class="dy-tl"><b class="dy-tl-n">${esc(dutyWho)}</b>${tl.roles.map(r => ui.chip(r, "blue")).join(" ")}
      ${list.length ? `<ul>${list.map(e => `<li${e.rest ? ' class="is-rest"' : ""}><span class="mono">${esc(hm1(e.from))}~${esc(hm1(e.to))}</span><span>${esc(e.what)}</span></li>`).join("")}</ul>` : ""}</div>`;
  }
  function dutyBody(v) {
    const K = C(), t = nowHM();
    const live = v.date === K.todayKey();   // 다른 날 편성표에는 '지금'이 없다
    const slots = v.guard.slots;
    const slotNow = live ? K.dutySlotAt(v, t) : -1, rowNow = live ? K.dutyRowAt(v, t) : -1;
    const slot = dutyPick != null && dutyPick < slots.length ? dutyPick : slotNow >= 0 ? slotNow : (live && slots.length && mins(t) >= mins(slots[slots.length - 1]) ? slots.length - 1 : 0);
    const from = slots[slot] || "", to = slot + 1 < slots.length ? slots[slot + 1] : v.guard.end;
    const c = v.counts, ld = v.lead;
    const stats = ui.stats([
      { label: "주간 인원", value: c ? c.day.sum : "-", sub: c ? "B터미널 " + c.day.b + " · C터미널 " + c.day.c : "" },
      { label: "야간", value: c ? c.night.sum : "-" },
      { label: "휴무", value: c ? c.off.sum : "-" },
      { label: "결원", value: v.absent.n || v.absent.text ? v.absent.n + "명" : "없음", sub: v.absent.text, tone: v.absent.n ? "warn" : "" },
      { label: "감독자", value: ld.sup.length ? ld.sup.length + "명" : "-", sub: ld.sup.join(" · ") },
      { label: "상황 · 순찰 반장", value: ld.patrol || "-", sub: ld.sub ? "조장 " + ld.sub : "" }
    ]);
    const name = (n) => n ? `<button type="button" class="dy-name" data-duty-who="${esc(n)}">${esc(n)}</button>` : '<span class="dy-blank">—</span>';
    const guard = K.dutyGuardAt(v, slot).map(sec => `<div class="dy-sec"><h3>${esc(sec.label)}</h3><ul class="dy-posts">
        ${sec.posts.map(p => `<li><span class="dy-post">${esc(p.label)}</span>${name(p.name)}</li>`).join("")}
        ${sec.rest.length ? `<li class="dy-rest"><span class="dy-post">휴게</span><span>${sec.rest.map(name).join(" ")}</span></li>` : ""}</ul></div>`).join("");
    const rows = v.screen.rows.map((x, i) => Object.assign({ i }, x)).filter(x => mins(x.from) < mins(to) && mins(x.to) > mins(from));
    const screen = v.screen.machines.map((m, mi) => `<div class="dy-mc"><h3>${esc(m.label)}</h3><div class="table-wrap"><table class="tbl dy-mini">
        <thead><tr><th>시간</th>${m.roles.map(ro => `<th>${esc(ro.label)}</th>`).join("")}<th>휴게</th></tr></thead>
        <tbody>${rows.map(x => {
          const now = x.i === rowNow && slot === slotNow;
          if (x.lunch) return `<tr${now ? ' data-now="true"' : ""}><td class="mono">${esc(hm1(x.from))}</td><td colspan="${m.roles.length + 1}" class="dy-lunch">점심 휴게</td></tr>`;
          const at = K.dutyScreenAt(v, x.i)[mi] || { roles: [], rest: "" };
          return `<tr${now ? ' data-now="true"' : ""}><td class="mono">${esc(hm1(x.from))}</td>${at.roles.map(r => `<td>${name(r.name)}</td>`).join("")}<td>${name(at.rest)}</td></tr>`;
        }).join("")}</tbody></table></div></div>`).join("");
    const names = K.dutyNames(v);
    return `${stats}
      <div class="seg dy-slots" role="group" aria-label="시간대">${slots.map((s, k) => `<button type="button" class="seg-btn" data-duty-slot="${k}" aria-pressed="${k === slot}">${esc(hm1(s))}${k === slotNow ? '<i class="dy-now">지금</i>' : ""}</button>`).join("")}</div>
      ${live && slotNow < 0 ? `<p class="dy-note">지금은 주간 근무 시간(${esc(hm1(slots[0] || ""))}~${esc(hm1(v.guard.end))})이 아닙니다.</p>` : ""}
      <div class="dy-grid">
        <div class="dy-col"><h3 class="dy-h">항공경비 <span class="mono">${esc(hm1(from))}~${esc(hm1(to))}</span></h3><div class="dy-secs">${guard}</div></div>
        <div class="dy-col"><h3 class="dy-h">검색요원 <span class="mono">${esc(hm1(from))}~${esc(hm1(to))}</span></h3><div class="dy-mcs">${screen}</div></div>
      </div>
      <div class="dy-find"><label for="dy-who">근무자 찾기</label><input id="dy-who" type="search" list="dy-names" autocomplete="off" placeholder="이름" value="${esc(dutyWho)}">
        <datalist id="dy-names">${names.map(n => `<option value="${esc(n)}"></option>`).join("")}</datalist></div>
      <div id="dy-tl-box">${dutyWhoHTML(v)}</div>`;
  }
  /* 근무 배치 — 최근 편성표(날짜 · 반) 고르기. 목록에 없는 지난 날짜는 날짜 칸으로 */
  function dutyPickHTML() {
    const K = C(), today = K.todayKey(), cur = boardDay();
    const shift = (n) => K.dayKey(K.dayStartMs(today) + n * 86400000);
    const chip = (x) => {
      const [md, w] = mdw(x.date).split(" ");
      return `<button type="button" class="dy-day" data-duty-day="${esc(x.date)}" aria-pressed="${x.date === cur}"><span class="dy-dd"><span class="mono">${esc(md)}</span> <small>${esc(w)}</small></span><span class="dy-dc"><b>${esc(x.crew ? x.crew + "반" : "-")}</b>${x.date === today ? '<i class="dy-now">오늘</i>' : ""}</span></button>`;
    };
    return `<div class="dy-pick"><div class="dy-days" role="group" aria-label="편성표 날짜">${K.dutyDays().reverse().map(chip).join("")}</div>
      <label class="dy-date"><span>날짜</span><input type="date" id="dy-date" value="${esc(cur)}" min="${esc(shift(-62))}" max="${esc(shift(7))}"></label></div>`;
  }
  function dutyHTML(board) {
    const K = C();
    if (!K.duty) return "";
    const d = dutySrc(board);
    const wrap = (meta, body) => `<section class="card scr-duty" id="scr-duty" aria-label="${board ? "근무 배치" : "오늘 근무"}">${dutyHead(meta, board)}${board && !d.hidden ? dutyPickHTML() : ""}${body}</section>`;
    if (d.hidden) return board ? wrap("", ui.empty(d.code === "login" ? "로그인 후 볼 수 있습니다." : "이 계정은 근무편성표를 볼 수 없습니다.")) : "";
    if (!d.data) {
      if (d.err && !d.loading) return wrap("CARES 연결 안 됨", `<p class="dy-msg">${esc(d.err)}<button type="button" class="link-btn" data-duty-retry>다시 시도</button></p>`);
      return wrap("불러오는 중", `<div class="scr-wait dy-wait" role="status"><span class="cfe-spin" aria-hidden="true"></span>CARES에서 ${board ? "" : "오늘 "}근무편성표를 불러오는 중입니다.</div>`);
    }
    const v = d.data, upDay = K.dayKey(v.updatedAt || 0);
    const stamp = v.updatedAt ? " · " + esc((board && upDay !== K.todayKey() ? K.mdk(upDay) + " " : "") + K.hm(v.updatedAt)) + " 수정" : "";
    const meta = esc(mdw(v.date)) + (v.has ? ` · <b>${esc(v.crew ? v.crew + "반" : "반 미정")}</b>${stamp}` : "") + (d.err ? ' · <span class="dy-stale">갱신 실패</span>' : "");
    if (!v.has) return wrap(meta, ui.empty(v.date === K.todayKey() ? "오늘 근무편성표가 아직 CARES에 없습니다." : "이 날짜의 근무편성표가 CARES에 없습니다."));
    return wrap(meta, dutyBody(v));
  }
  function pickDay(iso) {
    boardDate = iso === C().todayKey() ? "" : iso;
    dutyPick = null;
    const job = loadBoard();
    paintDuty();
    return job;
  }
  /* 근무 배치 읽기 — 오늘 묶음(날짜 목록 포함)을 먼저, 고른 날이 오늘이 아니면 그 날짜도 */
  async function loadBoard(force) {
    const K = C();
    await K.load({ parts: ["duty"], force: !!force });
    const day = boardDay();
    if (day !== K.todayKey() && !K.duty().hidden) {
      const job = K.loadDutyDay(day, force);
      paintDuty();
      await job;
    }
    paintDuty();
  }
  const boardHTML = () => `<div id="scr-duty-slot" data-board>${dutyHTML(true)}</div>`;
  function mountBoard(root) {
    dutyPick = null;
    wireDuty($("#scr-duty", root), true);
    ensureTimer();
    return loadBoard();
  }
  function wireDuty(box, board) {
    if (!box) return;
    $$("[data-duty-day]", box).forEach(b => b.onclick = () => pickDay(b.dataset.dutyDay));
    const dt = $("#dy-date", box);
    if (dt) dt.onchange = () => { if (/^\d{4}-\d{2}-\d{2}$/.test(dt.value)) pickDay(dt.value); };
    $$("[data-duty-slot]", box).forEach(b => b.onclick = () => {
      const k = Number(b.dataset.dutySlot), d = dutySrc(board).data;
      dutyPick = d && d.date === C().todayKey() && k === C().dutySlotAt(d, nowHM()) ? null : k;
      paintDuty();
    });
    $$("[data-duty-who]", box).forEach(b => b.onclick = () => {
      dutyWho = b.dataset.dutyWho || "";
      const inp = $("#dy-who", box);
      if (inp) inp.value = dutyWho;
      paintDutyWho();
    });
    const inp = $("#dy-who", box);
    if (inp) inp.oninput = () => { dutyWho = ui.searchValue(inp.value); paintDutyWho(); };
    const rt = $("[data-duty-retry]", box);
    if (rt) rt.onclick = () => { if (board) loadBoard(true); else C().load({ parts: ["duty"], force: true }).then(paintDuty); paintDuty(); };
  }
  function paintDutyWho() {
    const box = document.getElementById("dy-tl-box"), d = dutySrc(onBoard()).data;
    if (box && d) box.innerHTML = dutyWhoHTML(d);
  }
  /* 오늘 근무 칸만 다시 — 근무자 찾기 입력 중이면 입력칸은 그대로 두고 나머지만 바꾼다(한글 조합 보호) */
  function paintDuty() {
    if (typeof document === "undefined" || !document) return;
    const box = document.getElementById("scr-duty"), board = onBoard();
    const html = dutyHTML(board);
    if (box) {
      const keep = document.activeElement && document.activeElement.id === "dy-who" ? document.activeElement : null;
      if (!html) { box.remove(); return; }
      const tmp = document.createElement("div");
      tmp.innerHTML = html;
      const next = tmp.firstElementChild;
      if (keep && next && $("#dy-who", next)) { ui.repaintKeep(box, next.innerHTML, keep); wireDuty(box, board); return; }
      box.replaceWith(next);
      wireDuty(next, board);
      return;
    }
    const slot = document.getElementById("scr-duty-slot");
    if (slot && html) { slot.innerHTML = html; wireDuty(slot.firstElementChild, board); }
  }

  /* ── 검색 라인 배치 ── */
  function tileHTML(u, idx) {
    const K = C();
    const ins = todayInsp(idx, u);
    const act = u.active;
    const late = act ? K.fmtDur(Date.now() - (act.reportedAtMs || Date.now())) : "";
    return `<button type="button" class="unit-tile" data-kind="${esc(u.kind)}" data-state="${esc(u.state)}" data-unit="${esc(u.id)}"
        title="${esc([u.label, u.model, u.serial, K.stateLabel(u)].filter(Boolean).join(" · "))}">
      <span class="ut-ico">${icon(u.kind === "xray" ? "xray" : "etd", 21)}</span>
      <span class="ut-body">
        <span class="ut-name">${dot(u.state)}<b>${esc(u.label)}</b></span>
        <span class="ut-sub mono">${esc(u.serial || u.model || "")}</span>
        <span class="ut-foot">${act ? ui.chip(K.stateLabel(u) + " · " + late, K.stateTone(u)) : u.state !== "ok" ? ui.chip(K.stateLabel(u), K.stateTone(u)) : ""}
          <span class="ut-ins${ins ? " done" : ""}">${ins ? icon("check", 14) + '<span>점검 <b class="mono">' + esc(K.hm(ins.inspectedAtMs)) + "</b></span>" : "오늘 미점검"}</span></span>
      </span>
    </button>`;
  }
  function laneHTML(m) {
    const lanes = m.xr.slice().sort((a, b) => (a.no || 99) - (b.no || 99));
    const placed = {};
    const cols = lanes.map(x => {
      const etds = m.etd.filter(e => e.lane && e.lane === x.no);
      etds.forEach(e => { placed[e.id] = true; });
      const all = [x].concat(etds);
      const worst = all.some(u => u.state === "bad") ? "bad" : all.some(u => u.state === "warn") ? "warn" : "ok";
      return `<div class="lane" data-state="${worst}">
        <div class="lane-h"><span class="lane-no mono">${esc(x.no || "?")}</span><span>검색대</span></div>
        ${tileHTML(x, m.idx)}
        <div class="lane-link" aria-hidden="true"></div>
        ${etds.length ? etds.map(e => tileHTML(e, m.idx)).join("") : '<span class="lane-none">배치된 ETD 없음</span>'}
      </div>`;
    });
    const zones = {};
    m.etd.filter(e => !placed[e.id]).forEach(e => { const k = placeOf(e); (zones[k] = zones[k] || []).push(e); });
    const zKeys = Object.keys(zones).sort((a, b) => (a === "예비") - (b === "예비") || a.localeCompare(b, "ko"));
    const zoneCol = zKeys.length ? `<div class="lane lane-zone">${zKeys.map(k => `<div class="zone">
        <div class="lane-h"><span>${esc(k)}</span><span class="mono">${zones[k].length}</span></div>
        ${zones[k].map(e => tileHTML(e, m.idx)).join("")}</div>`).join("")}</div>` : "";
    return `<section class="card scr-lanes" aria-label="검색 라인 배치">
      <h2 class="card-title">검색 라인 배치<span class="spacer"></span><span class="dc-meta">CARES 장비 위치 기준</span></h2>
      ${lanes.length || zKeys.length ? `<div class="lane-board" style="--lanes:${Math.max(1, lanes.length)};--cols:${Math.max(1, lanes.length) + (zKeys.length ? 1 : 0)}">${cols.join("")}${zoneCol}</div>` : ui.empty("CARES에 등록된 검색장비가 없습니다.")}
    </section>`;
  }

  /* ── 일일점검 이행 (장비 × 최근 28일) ── */
  function heatHTML(m) {
    const K = C();
    if (!K.has("history")) return `<section class="card scr-heat" aria-label="일일점검 이행"><h2 class="card-title">일일점검 이행</h2>
      <div class="scr-wait" role="status"><span class="cfe-spin" aria-hidden="true"></span>최근 점검 기록을 불러오는 중입니다.</div></section>`;
    const days = K.lastDays(DAYS);
    const today = K.todayKey();
    const from = K.dayStartMs(days[0]), to = Date.now();
    const wd = (k) => new Date(k + "T12:00:00Z").getUTCDay();
    const head = days.map((k, i) => {
      const w = wd(k);
      const mid = i === DAYS / 2;   // 좁은 화면(14일)에서 첫 칸
      const first = i === 0 || mid || k.slice(8) === "01";
      const show = k === today || first || w === 1;
      const lb = k === today ? "오늘" : first ? Number(k.slice(5, 7)) + "." + Number(k.slice(8)) : String(Number(k.slice(8)));
      return `<span class="hc-h${k === today ? " today" : ""}${w === 0 || w === 6 ? " we" : ""}${mid && k.slice(8) !== "01" ? " hc-mid" : ""}${w === 1 && !first && k !== today ? " wk" : ""}"${mid && w === 1 ? ' data-d="' + esc(String(Number(k.slice(8)))) + '"' : ""}>${show ? esc(lb) : ""}</span>`;
    }).join("");
    const rows = m.us.map(u => {
      const o = m.idx[u.id] || { days: {}, last: {} };
      const down = K.downDays(u.id, from, to);
      let done = 0;
      const cells = days.map(k => {
        const logs = o.days[k] || [];
        const isDown = !!down[k];
        const st = logs.length ? "done" : isDown ? "down" : k === today ? "wait" : "miss";
        if (logs.length) done++;
        const d = new Date(k + "T12:00:00Z");
        const bad = logs.reduce((n, r) => n + K.badCount(r), 0);
        const tip = K.mdk(k) + " (" + WEEK[d.getUTCDay()] + ") " + (logs.length
          ? "점검 " + logs.map(r => K.hm(r.inspectedAtMs) + " " + (r.inspector || "")).join(", ") + (bad ? " · 불량 " + bad : "") + (isDown ? " · 고장·수리 중" : "")
          : isDown ? "고장·수리 중 · 미점검" : k === today ? "아직 점검 전" : "미점검");
        return `<i class="hc" data-st="${st}"${bad ? ' data-bad="1"' : ""} title="${esc(tip)}"></i>`;
      }).join("");
      const rate = Math.round(done / DAYS * 100);
      /* 정기점검 최근일 — 주기(주간 7일 · 월간 31일)를 넘기면 경과 표시 */
      const last = (t) => {
        const r = o.last[t];
        if (!r) return '<span class="heat-last mono" title="기록 없음">-</span>';
        const gap = Math.round((K.dayStartMs(today) - K.dayStartMs(K.dayKey(r.inspectedAtMs))) / 86400000);
        const late = gap > CYCLE[t];
        return `<span class="heat-last mono${late ? " late" : ""}" title="${esc((t === "weekly" ? "주간" : "월간") + " 점검 " + K.mdk(K.dayKey(r.inspectedAtMs)) + " · " + gap + "일 경과" + (r.inspector ? " · " + r.inspector : ""))}">${esc(K.mdk(K.dayKey(r.inspectedAtMs)))}</span>`;
      };
      return `<div class="heat-row">
        <span class="heat-lb"><b>${esc(u.label)}</b><small class="mono">${esc(u.serial)}</small></span>
        <span class="heat-cells">${cells}</span>
        <span class="heat-rate mono${rate < 80 ? " low" : ""}">${rate}%</span>
        ${last("weekly")}
        ${last("monthly")}
      </div>`;
    }).join("");
    return `<section class="card scr-heat" aria-label="일일점검 이행">
      <h2 class="card-title">일일점검 이행<span class="dc-meta"><span class="hl-long">최근 ${DAYS}일</span><span class="hl-short">최근 ${DAYS / 2}일</span></span><span class="spacer"></span>
        <span class="heat-legend"><span><i class="hc" data-st="done"></i>점검</span><span><i class="hc" data-st="miss"></i>미점검</span><span><i class="hc" data-st="down"></i>고장·수리</span></span></h2>
      ${m.us.length ? `<div class="heat-wrap"><div class="heat">
        <div class="heat-row heat-head"><span class="heat-lb"></span><span class="heat-cells">${head}</span>
          <span class="heat-rate">이행</span><span class="heat-last">주간</span><span class="heat-last">월간</span></div>
        ${rows}</div></div>` : ui.empty("점검 기록이 없습니다.")}
    </section>`;
  }

  /* ── 검색 환경 (지점 × 지표) ── */
  function envHTML(m) {
    const K = C();
    const rows = m.rows;
    if (!rows.length) return `<section class="card scr-env"><h2 class="card-title">검색 환경</h2>${ui.empty("센서 수신값이 없습니다.")}</section>`;
    const cond = K.condensation(rows);
    const thTxt = (id, key) => {
      const th = K.thFor(id, key);
      return th.min != null && th.max != null ? th.min + "~" + th.max : th.max != null ? "≤ " + th.max : th.min != null ? "≥ " + th.min : "기준 없음";
    };
    const body = K.METRICS.map(mt => `<tr><th scope="row">${esc(mt.label)}<small>${esc(mt.unit)}</small></th>
      ${rows.map(r => {
        if (r.offline) return '<td class="env-off">—</td>';
        const v = r.vals[mt.key];
        const over = r.over.indexOf(mt.key) >= 0;
        return `<td class="mono${over ? " over" : ""}" title="${esc(r.name + " " + mt.label + " 기준 " + thTxt(r.id, mt.key))}">${esc(fmtN(v, mt.dec))}${over ? '<span class="sr-only"> 기준 초과</span>' : ""}</td>`;
      }).join("")}</tr>`).join("");
    return `<section class="card scr-env" aria-label="검색 환경">
      <h2 class="card-title">검색 환경<span class="spacer"></span><span class="dc-meta">센서 3분 주기</span></h2>
      <div class="table-wrap"><table class="tbl env-tbl">
        <thead><tr><th></th>${rows.map(r => `<th scope="col"><span class="env-h">${dot(r.offline ? "off" : r.over.length ? "warn" : "ok")}${esc(r.name)}</span>
          <small>${r.offline ? "오프라인" : esc(K.hm(r.at) + " 수신")}</small></th>`).join("")}</tr></thead>
        <tbody>${body}</tbody></table></div>
      <div class="env-cond" data-level="${esc(cond.level)}"><div class="ec-top">${ui.chip(LV[cond.level][0], LV[cond.level][1])}
        ${cond.margin != null ? `<b class="mono">여유 ${esc(fmtN(cond.margin, 1))}℃</b>` : ""}<span class="spacer"></span>${ui.tip("가장 습한 지점의 이슬점과 가장 차가운 지점의 온도를 비교합니다. 습한 공기가 차가운 장비 표면(X-ray 터널 내벽·검출기)에 닿으면 결로가 생기므로 여유가 3℃ 이하이면 주의, 0℃ 이하이면 결로 발생 조건입니다. 임계치는 CARES 기기별 설정값입니다.", "결로 판정 기준")}</div>
        <p>${esc(cond.text)}</p></div>
    </section>`;
  }

  /* ── 최근 고장·수리 ── */
  function faultsHTML(m) {
    const K = C();
    if (!K.has("repairs")) return `<section class="card scr-faults" aria-label="최근 고장·수리"><h2 class="card-title">최근 고장·수리</h2>
      <div class="scr-wait" role="status"><span class="cfe-spin" aria-hidden="true"></span>고장 기록을 불러오는 중입니다.</div></section>`;
    const list = K.state.repairs.slice().sort((a, b) => (b.reportedAtMs || 0) - (a.reportedAtMs || 0)).slice(0, 5);
    return `<section class="card scr-faults" aria-label="최근 고장·수리">
      <h2 class="card-title">최근 고장·수리<span class="spacer"></span><button type="button" class="link-btn" data-go-equip="repairs">전체 이력</button></h2>
      ${list.length ? `<div class="flt-list">${list.map(r => {
        const u = K.unitById(r.equipmentId);
        const rs = K.repairStatus(r);
        const cz = K.CAUSE[r.causeCategory];
        const dur = r.resolvedAtMs ? K.fmtDur(r.resolvedAtMs - r.reportedAtMs) : K.fmtDur(Date.now() - r.reportedAtMs) + " 경과";
        return `<button type="button" class="flt-row" data-repair="${esc(r.id)}">
          <span class="flt-d mono">${esc(K.mdk(K.dayKey(r.reportedAtMs)))}</span>
          <span class="flt-b"><b>${esc(u ? u.label : (r.equipmentName || "장비"))}</b><span class="flt-s">${esc(r.symptom || "-")}</span></span>
          <span class="flt-m">${cz ? ui.chip(cz.label, cz.tone) : ""}${ui.chip(K.RS_META[rs].label, K.RS_META[rs].tone)}<small class="mono">${esc(dur)}</small></span>
        </button>`;
      }).join("")}</div>` : ui.empty("고장 기록이 없습니다.")}
    </section>`;
  }

  /* 보안검색 실적(월별) · 관련 문서 — CARES 와 무관한 공용 DB 자료라 CARES 를 못 읽어도 보인다 */
  const extraHTML = () => (window.SemisScrStats ? SemisScrStats.cardHTML() : "") + (window.SemisDocs && SemisDocs.list(MOD).length ? SemisDocs.card(MOD) : "");
  const dutySlot = () => `<div id="scr-duty-slot">${dutyHTML()}</div>`;
  function bodyHTML(s) {
    if (!s.ts && !s.err) return `<div class="scr-wait" role="status"><span class="cfe-spin" aria-hidden="true"></span>CARES에서 장비 · 점검 기록을 불러오는 중입니다.</div>` + dutySlot() + extraHTML();
    if (s.err && !s.equips.length) return `<section class="card">${ui.empty("CARES에 연결하지 못했습니다. (" + s.err + ")",
      '<button type="button" class="btn btn-ghost btn-sm" data-scr-retry>다시 시도</button>')}</section>` + dutySlot() + extraHTML();
    const m = summary(s);
    return statsHTML(m) + todoHTML(m) + dutySlot() + laneHTML(m) + (m.env ? `<div class="scr-grid">${envHTML(m)}${faultsHTML(m)}</div>` : faultsHTML(m)) + logHTML() + heatHTML(m) + extraHTML();
  }

  /* ── 조작 연결 ── */
  function goEquip(tab, opts) {
    if (window.SemisEquip) SemisEquip.setTab(tab || "list", opts);
    SeMIS.navigate("scr-equip");
  }
  function wire(root) {
    $$("[data-unit]", root).forEach(b => b.onclick = () => {
      if (window.SemisEquip && SemisEquip.openUnit) SemisEquip.openUnit(b.dataset.unit);
    });
    $$("[data-repair]", root).forEach(b => b.onclick = () => {
      if (window.SemisEquip && SemisEquip.openRepair) SemisEquip.openRepair(b.dataset.repair);
    });
    $$("[data-go-equip]", root).forEach(b => b.onclick = () => goEquip(b.dataset.goEquip));
    $$("[data-scr-log]", root).forEach(b => b.onclick = () => { logTab = b.dataset.scrLog; paint(); });
    const rt = $("[data-scr-retry]", root);
    if (rt) rt.onclick = () => refresh(true);
    if (window.SemisScrStats) SemisScrStats.wire($("#ss-card", root) || root.querySelector("#ss-card"));
    if (window.SemisDocs) SemisDocs.wire(root, paint);
    wireDuty($("#scr-duty", root));
  }
  function paint() {
    const box = document.getElementById("scr-body");
    if (!box) return;
    const s = C().state;
    const typing = document.activeElement && document.activeElement.id === "dy-who" && box.contains(document.activeElement) ? document.activeElement : null;
    if (typing) ui.repaintKeep(box, bodyHTML(s), typing);   // 근무자 찾기 입력 중 — 입력칸은 그대로(한글 조합 보호)
    else box.innerHTML = bodyHTML(s);
    const meta = document.getElementById("scr-meta");
    if (meta) meta.textContent = metaText(s);
    wire(box);
  }
  async function refresh(force) {
    const btn = document.getElementById("scr-refresh");
    if (btn) { btn.disabled = true; btn.classList.add("is-busy"); }
    const onStatus = !!document.getElementById("scr-body");
    const parts = onStatus ? undefined : DASH_PARTS;
    await Promise.all([C().load(force ? { parts, force: true } : { parts }),
      onStatus || document.getElementById("td-duty") ? C().load({ parts: ["duty"], force: !!force }) : null]);
    if (btn) { btn.disabled = false; btn.classList.remove("is-busy"); }
    paint(); paintDash();
  }

  /* 5분마다 새로 읽기 — 보안검색 현황 · 대시보드를 보고 있을 때만(다른 탭·화면에서는 쉰다).
     장비·센서·오늘 점검(live)만 강제로 다시 읽고, 고장 기록은 10분 유효기간이 지났을 때만. */
  const DASH_PARTS = ["live", "repairs"];
  let timer = 0;
  function ensureTimer() {
    if (timer || typeof setInterval === "undefined") return;
    timer = setInterval(() => {
      const r = route();
      if (typeof document !== "undefined" && !document.hidden && onBoard()) { loadBoard(); return; }   // 협력사 · 보안요원 › 근무 배치
      if ((r !== MOD && r !== "dashboard") || (typeof document !== "undefined" && document.hidden)) return;
      const onDuty = !C().duty().hidden && !!(document.getElementById("scr-duty-slot") || document.getElementById("td-duty"));
      if (!document.getElementById("scr-body") && !document.getElementById("dash-scr") && !onDuty) return;
      if (onDuty) C().load({ parts: ["duty"] }).then(() => { paintDuty(); paintTodayDuty(); });
      if (!document.getElementById("scr-body") && !document.getElementById("dash-scr")) return;
      C().load({ parts: DASH_PARTS, force: ["live"] }).then(() => { paint(); paintDash(); });
    }, 300000);
  }

  function render(root) {
    const s = C().state;
    root.innerHTML = ui.head({
      title: TITLE,
      meta: "인천화물터미널 B동",
      actions: `<span class="scr-meta" id="scr-meta">${esc(metaText(s))}</span>
        <button type="button" class="btn btn-ghost btn-sm ph-rare" id="scr-refresh" title="CARES 자료 새로고침">${icon("refresh", 16)}<span>새로고침</span></button>`
    }) + `<div id="scr-body">${bodyHTML(s)}</div>`;
    wire(root);
    $("#scr-refresh", root).onclick = () => refresh(true);
    const v = s.ver;
    C().load().then(st2 => { if (st2.ver !== v) paint(); });
    dutyPick = null;
    C().load({ parts: ["duty"] }).then(paintDuty);
    ensureTimer();
  }

  /* ── 대시보드 띠 (메인 · 화물보안 대시보드 공용 칸 조각) ── */
  function monthBars(n) {
    const K = C();
    const now = K.todayKey();
    const y = Number(now.slice(0, 4)), mo = Number(now.slice(5, 7));
    const out = [];
    for (let i = (n || 6) - 1; i >= 0; i--) {
      let yy = y, mm = mo - i;
      while (mm <= 0) { mm += 12; yy--; }
      const key = yy + "-" + String(mm).padStart(2, "0");
      out.push({ key, label: mm + "월", n: K.state.repairs.filter(r => r.reportedAtMs && K.dayKey(r.reportedAtMs).slice(0, 7) === key).length });
    }
    return out;
  }
  function cellLanes(m) {
    const K = C();
    const lanes = m.xr.slice().sort((a, b) => (a.no || 99) - (b.no || 99));
    const placed = {};
    const laneRows = lanes.map(x => {
      const es = m.etd.filter(e => e.lane === x.no);
      es.forEach(e => { placed[e.id] = true; });
      return `<div class="ml-row"><span class="ml-x" data-state="${esc(x.state)}" title="${esc(x.label + " " + K.stateLabel(x))}">${esc(x.short)}</span>
        <i class="ml-link" aria-hidden="true"></i>${es.map(e => `<span class="ml-e" data-state="${esc(e.state)}" title="${esc(e.label + " " + K.stateLabel(e))}">${esc(e.short)}</span>`).join("") || '<span class="ml-none">—</span>'}</div>`;
    }).join("");
    const rest = m.etd.filter(e => !placed[e.id]);
    const restTxt = rest.map(e => `<span class="ml-e" data-state="${esc(e.state)}" title="${esc(e.label + " · " + placeOf(e))}">${esc(e.short)}</span><small>${esc(placeOf(e))}</small>`).join("");
    return `<button type="button" class="dscr-cell" data-dgo="scr-status" title="검색 라인 배치 보기">
        <span class="dscr-h">검색 라인</span>
        <span class="ml">${laneRows}${rest.length ? `<span class="ml-rest">${restTxt}</span>` : ""}</span>
      </button>`;
  }
  function cellInsp(m) {
    const K = C();
    return `<button type="button" class="dscr-cell" data-dgo="scr-status" title="일일점검 현황 보기">
        <span class="dscr-h">오늘 일일점검</span>
        <span class="dscr-n mono"><b>${m.done.length}</b>/${m.us.length}</span>
        <span class="ins-dots">${m.us.map(u => `<span class="ins-dot${todayInsp(m.idx, u) ? " on" : ""}" title="${esc(u.label + (todayInsp(m.idx, u) ? " 점검 완료" : " 미점검"))}">${esc(u.short)}</span>`).join("")}</span>
        <span class="dscr-sub">${m.lastIns ? "최근 " + esc(K.hm(m.lastIns.inspectedAtMs) + " · " + (m.lastIns.inspector || "")) : "오늘 기록 없음"}</span>
      </button>`;
  }
  function cellFaults(m) {
    const K = C();
    if (K.failed && K.failed("repairs")) return `<button type="button" class="dscr-cell" data-dgo="scr-equip" data-dtab="repairs" title="고장·수리 이력 보기">
        <span class="dscr-h">장비 고장<span class="dscr-hm">최근 6개월</span></span>
        <span class="dscr-sub"><b class="warn">고장 기록을 불러오지 못했습니다</b> · 새로고침으로 재조회</span>
      </button>`;
    const bars = monthBars(6);
    const bmax = Math.max(1, ...bars.map(b => b.n));
    const lastR = K.state.repairs.slice().sort((a, b) => (b.reportedAtMs || 0) - (a.reportedAtMs || 0))[0];
    const lastU = lastR ? K.unitById(lastR.equipmentId) : null;
    return `<button type="button" class="dscr-cell" data-dgo="scr-equip" data-dtab="repairs" title="고장·수리 이력 보기">
        <span class="dscr-h">장비 고장<span class="dscr-hm">최근 6개월</span></span>
        <span class="mb" role="img" aria-label="${esc("월별 고장 신고 " + bars.map(b => b.label + " " + b.n + "건").join(", "))}">${bars.map(b => `<span class="mb-c" title="${esc(b.label + " " + b.n + "건")}">
          <span class="mb-v mono">${b.n || ""}</span><span class="mb-bar"><i style="height:${Math.round(b.n / bmax * 100)}%"></i></span><span class="mb-l">${esc(b.label)}</span></span>`).join("")}</span>
        <span class="dscr-sub">${m.active.length ? `<b class="bad">진행 중 ${m.active.length}건</b>` : "진행 중 없음"}${lastR ? " · 최근 " + esc(K.mdk(K.dayKey(lastR.reportedAtMs)) + " " + (lastU ? lastU.label : (lastR.equipmentName || ""))) : ""}</span>
      </button>`;
  }
  /* 검색 환경 — 센서 지점마다 한 칸(온도 · 습도 · 이슬점 · 기준 초과) + 결로 판정 칸 */
  function cellSensor(r) {
    const K = C();
    const overTxt = r.over.map(k => {
      const mt = K.METRICS.find(x => x.key === k);
      return mt ? mt.label + " " + fmtN(r.vals[k], mt.dec) : k;
    });
    return `<button type="button" class="dscr-cell env-cell" data-dgo="scr-status" title="${esc(r.name + " 검색 환경 보기")}">
        <span class="dscr-h"><span class="env-h">${dot(r.offline ? "off" : r.over.length ? "warn" : "ok")}${esc(r.name)}</span><span class="dscr-hm mono">${r.offline ? "오프라인" : esc(K.hm(r.at))}</span></span>
        ${r.offline ? '<span class="env-big off">수신 없음</span>'
          : `<span class="env-big mono"><b>${esc(fmtN(r.vals.temp, 1))}</b>℃<span class="env-rh"><b>${esc(fmtN(r.vals.humidity, 0))}</b>%</span></span>
        <span class="env-dp">이슬점 <b class="mono">${esc(fmtN(r.vals.dewPoint, 1))}℃</b></span>`}
        <span class="dscr-sub">${r.offline ? esc(r.role) : overTxt.length ? `<b class="warn">기준 초과 · ${esc(overTxt.join(" · "))}</b>` : "모든 지표 기준 이내"}</span>
      </button>`;
  }
  function cellCond(m) {
    const K = C();
    const cond = K.condensation(m.rows);
    return `<button type="button" class="dscr-cell env-cell" data-dgo="scr-status" data-level="${esc(cond.level)}" title="결로 판정 보기">
        <span class="dscr-h">결로 판정</span>
        <span class="env-cond-lv">${ui.chip(LV[cond.level][0], LV[cond.level][1])}</span>
        <span class="dscr-n mono">${cond.margin != null ? `<b>${esc(fmtN(cond.margin, 1))}</b>℃ 여유` : "-"}</span>
        <span class="dscr-sub">${esc(cond.text)}</span>
      </button>`;
  }
  const waitCells = (n) => `<div class="dscr-cells c${n} is-wait" aria-hidden="true">${"<div class=\"dscr-cell\"><i class=\"sk\"></i><i class=\"sk sk-2\"></i></div>".repeat(n)}</div>`;
  function stripInner(s, kind) {
    const n = kind === "env" ? 4 : 3;
    if (!s.ts && !s.err) return waitCells(n);
    if (s.err && !s.equips.length) return `<div class="dscr-err">CARES에 연결하지 못했습니다.<button type="button" class="link-btn" data-dscr-retry>다시 시도</button></div>`;
    const m = summary(s);
    if (kind === "env") {
      const rows = m.rows.slice(0, 3);
      return `<div class="dscr-cells c4">${rows.map(cellSensor).join("")}${cellCond(m)}</div>`;
    }
    return `<div class="dscr-cells c3">${cellLanes(m)}${cellInsp(m)}${cellFaults(m)}</div>`;
  }
  const dashInner = (s) => stripInner(s, "env");
  /* 메인 대시보드 — 검색 환경 띠 */
  function dashHTML() {
    const s = C().state;
    const sd = SeMIS.menuForModule && SeMIS.menuForModule("sec-dash");
    const sdOk = !!(sd && SeMIS.navVisible(sd) && SeMIS.hasModule("sec-dash"));
    return `<section class="dash-scr" id="dash-scr" aria-label="검색 환경">
      <div class="dc-head"><h2>검색 환경</h2><span class="dc-meta" id="dscr-meta">${esc(metaText(s))}</span>
        <span class="spacer"></span><button type="button" class="link-btn" data-dgo="${sdOk ? "sec-dash" : "scr-status"}">전체 보기</button></div>
      <div class="dscr-body" id="dscr-body">${stripInner(s, "env")}</div>
    </section>`;
  }
  /* 화물보안 대시보드 — 화물 보안검색 띠(검색 라인 · 오늘 일일점검 · 장비 고장) */
  function opsHTML() {
    const s = C().state;
    return `<section class="dash-scr sd-scr" id="sd-scr" aria-label="화물 보안검색">
      <div class="dc-head"><h2>화물 보안검색</h2><span class="dc-meta" id="sdscr-meta">${esc(metaText(s))}</span>
        <span class="spacer"></span><button type="button" class="link-btn" data-dgo="scr-status" aria-label="보안검색 현황 전체 보기">전체 보기</button></div>
      <div class="dscr-body" id="sdscr-body">${stripInner(s, "ops")}</div>
    </section>`;
  }
  /* 메인 대시보드 '오늘' 줄의 검색 환경 칸(#td-scr) — 센서 기준 초과 · 결로 판정 한 줄 */
  function todayEnv(s) {
    if (!s.ts && !s.err) return { sub: "불러오는 중", val: "·", tone: "" };
    if (s.err && !s.equips.length) return { sub: "CARES 연결 안 됨", val: "-", tone: "" };
    const m = summary(s);
    const off = m.rows.filter(r => r.offline).length;
    const cond = C().condensation(m.rows);
    const sub = (m.over ? "기준 초과 " + m.over : "기준 이내") + " · " + LV[cond.level][0] + (off ? " · 수신 없음 " + off : "");
    const tone = cond.level === "danger" || m.over ? "bad" : cond.level === "watch" || off ? "warn" : "";
    const val = cond.margin != null ? fmtN(cond.margin, 1) + "℃" : "-";
    return { sub, val, tone };
  }
  function paintToday() {
    if (typeof document === "undefined" || !document) return;
    const el = document.getElementById("td-scr");
    if (!el) return;
    el.hidden = !C().envOn();
    const t = todayEnv(C().state);
    const sb = el.querySelector(".td-s"), vl = el.querySelector(".td-v");
    if (sb) sb.textContent = t.sub;
    if (vl) vl.innerHTML = '<b class="mono" title="결로 여유">' + esc(t.val) + "</b>";
    el.classList.toggle("tone-bad", t.tone === "bad");
    el.classList.toggle("tone-warn", t.tone === "warn");
  }
  /* 메인 대시보드 '오늘' 줄의 오늘 근무 칸(#td-duty) — 반 · 감독자 · 주간 인원. 볼 수 없는 계정이면 숨김 */
  function todayDuty() {
    const d = C().duty ? C().duty() : null;
    if (!d || d.hidden) return null;
    if (!d.data) return d.err && !d.loading ? { sub: "CARES 연결 안 됨", val: "-" } : { sub: "불러오는 중", val: "·" };
    const v = d.data;
    if (!v.has) return { sub: "오늘 편성표 없음", val: "-" };
    return { sub: (v.crew ? v.crew + "반" : "반 미정") + (v.lead.sup.length ? " · 감독자 " + v.lead.sup.join(" · ") : ""), val: v.counts ? v.counts.day.sum : "-" };
  }
  /* '오늘' 줄에 칸을 둘지 — 로그인(내부 계정) 탭만, 함수가 이미 거절한 계정은 빼고 */
  function dutyRowOk() {
    const A = window.SemisSync && SemisSync.auth, me = A && A.session ? A.session() : null;
    const d = C() && C().duty ? C().duty() : null;
    return !!(me && me.kind === "user" && d && !(d.hidden && d.code === "role"));
  }
  function paintTodayDuty() {
    if (typeof document === "undefined" || !document) return;
    const el = document.getElementById("td-duty");
    if (!el) return;
    const t = todayDuty();
    el.hidden = !t;
    if (!t) return;
    const sb = el.querySelector(".td-s"), vl = el.querySelector(".td-v");
    if (sb) sb.textContent = t.sub;
    if (vl) vl.innerHTML = '<b class="mono" title="주간 인원">' + esc(t.val) + "</b>";
  }
  function wireDash(box) {
    $$("[data-dgo]", box).forEach(b => b.onclick = () => {
      if (b.dataset.dgo === "scr-equip") goEquip(b.dataset.dtab || "list");
      else SeMIS.navigate(b.dataset.dgo);
    });
    const rt = $("[data-dscr-retry]", box);
    if (rt) rt.onclick = () => refresh(true);
  }
  function paintDash() {
    if (typeof document === "undefined" || !document) return;   // 창이 닫힌 뒤 늦게 도착한 응답
    const s = C().state;
    paintToday();
    [["dash-scr", "dscr", "env"], ["sd-scr", "sdscr", "ops"]].forEach(([id, pre, kind]) => {
      const box = document.getElementById(id);
      if (!box) return;
      $("#" + pre + "-body", box).innerHTML = stripInner(s, kind);
      $("#" + pre + "-meta", box).textContent = metaText(s);
      wireDash(box);
    });
  }
  function mountDash() {
    const boxes = ["dash-scr", "sd-scr"].map(id => document.getElementById(id)).filter(Boolean);
    const td = document.getElementById("td-scr"), tdd = document.getElementById("td-duty");
    if (tdd) { paintTodayDuty(); C().load({ parts: ["duty"] }).then(paintTodayDuty); ensureTimer(); }
    if (!boxes.length && !td) return;
    if (td) paintToday();
    boxes.forEach(wireDash);
    const v = C().state.ver;
    C().load({ parts: DASH_PARTS }).then(st2 => { if (st2.ver !== v) paintDash(); });
    ensureTimer();
  }

  SeMIS.registerModule(MOD, { title: TITLE, render });
  window.SemisScreen = { dashHTML, opsHTML, mountDash, paintDash, summary, monthBars, refresh, dashInner, metaText, todayInsp, todayEnv, paintToday, todoItems, logRows,
    dutyHTML, paintDuty, boardHTML, mountBoard, loadBoard, setBoardDate(d) { boardDate = d || ""; }, todayDuty, paintTodayDuty, dutyRowOk, setDutyWho(n) { dutyWho = String(n || ""); }, setDutyPick(k) { dutyPick = k == null ? null : Number(k); },
    setLogTab(k) { logTab = k === "issue" ? "issue" : "today"; } };
})();
