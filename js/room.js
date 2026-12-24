/* 회의실 예약현황 — 운영지원파트가 따로 운영하는 페이지를 거의 꽉 찬 공통 패널로 띄운다.
   입구([data-room-open]): 허브 패널 아래 명패 · 패널을 접었을 때와 태블릿은 레일 · 모바일은 전체 메뉴 시트 · 통합 검색.
   원본은 그 페이지 하나 — 여기에는 자료를 받거나 저장하지 않는다. 그 페이지가 멈춰도 이 화면은 그대로이고 패널 안에만 상태를 알린다. */
"use strict";

window.SemisRoom = (() => {
  const S = () => window.SeMIS;
  const PID = "room";
  const URL_ = "https://icnkf-meeting-room.vercel.app/";
  const TITLE = "회의실 예약현황";
  const SLOW = 10000;   // 이만큼 지나도 안 열리면 새 창 안내
  let timer = 0;

  /* 내부 직원만 — 접수 카운터 · 아르고와 같은 기준(협력업체 · 서명 세션 · 메뉴 범위 계정 제외) */
  function ok() {
    const u = S().user;
    return !!u && u.role !== "signer" && u.role !== "vendor" && !(S().scoped && S().scoped());
  }
  const isOpen = () => !!(window.SemisPanel && SemisPanel.isOpen(PID));
  const newWin = () => window.open(URL_, "_blank", "noopener");
  function stop() { clearTimeout(timer); timer = 0; }

  function render(body) {
    stop();
    /* sandbox: 그 페이지가 H:drive 창의 주소를 바꾸지 못하게 하고, 예약 등록 · 확인 창 · 인쇄 · 내려받기는 그대로 쓴다 */
    body.innerHTML = '<div class="rm-wait" role="status"><i class="rm-spin" aria-hidden="true"></i><span>예약현황을 불러오는 중입니다.</span></div>' +
      '<iframe class="rm-frame" title="' + TITLE + '" src="' + URL_ + '" referrerpolicy="no-referrer" allow="fullscreen" ' +
      'sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads"></iframe>';
    const wait = body.querySelector(".rm-wait");
    body.querySelector(".rm-frame").addEventListener("load", () => { stop(); wait.hidden = true; });
    timer = setTimeout(() => {
      wait.classList.add("slow");
      wait.innerHTML = '<span>회의실 페이지 연결이 지연되고 있습니다.</span><button type="button" class="btn btn-ghost btn-sm">새 창에서 열기</button>';
      wait.querySelector("button").onclick = newWin;
    }, SLOW);
  }
  function open() {
    if (!ok() || !window.SemisPanel || isOpen()) return null;
    return SemisPanel.open({
      id: PID, title: TITLE, icon: "door", cls: "pnl-room", render,
      actions: '<button type="button" class="btn btn-ghost btn-sm" data-room-win>' + S().icon("external", 16) + '<span>새 창</span></button>',
      onActs: (box) => { box.querySelector("[data-room-win]").onclick = newWin; },
      onClose: () => { stop(); const h = SemisPanel.get(PID); if (h) h.body.innerHTML = ""; }   // 다시 열면 최신 예약
    });
  }
  function close() { if (window.SemisPanel) SemisPanel.close(PID); }

  function paint() {
    const on = ok();
    document.querySelectorAll("[data-room-open]").forEach(b => { b.hidden = !on; });
  }
  document.addEventListener("click", (e) => {
    const b = e.target && e.target.closest && e.target.closest("[data-room-open]");
    if (b) { e.preventDefault(); open(); }
  });
  SeMIS.onSupport(paint);
  if (window.SemisSearch) SemisSearch.register({
    id: PID, group: TITLE, ico: "door",
    items: () => (ok() ? [{ title: TITLE, sub: "월별 예약 확인", text: [TITLE, "회의실 예약 현황", "미팅룸", "회의 장소"], route: "", pick: () => open() }] : [])
  });

  return { open, close, isOpen, ok, URL: URL_ };
})();
