/* 주간업무보고 — '보고 건' 묶기 · 보고 제외 판정(순수 계산, 화면 · 서버 없음). js/weekly.js 가 쓴다.
   보고 건 = 한 행사 · 과제의 준비 · 진행 · 결과 보고처럼 나뉜 일정 · 할 일. 이름에서 단계 말(준비 · 회신 · 결과 보고 …)과
   흔한 말(보안 · 점검 …)을 덜어 낸 '주제'가 같고 날짜가 가까우면 한 건으로 본다. 잘못 묶는 것이 못 묶는 것보다 나쁘므로 문턱을 높게 둔다. */
"use strict";

(() => {
  const clean = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  /* ── 보고 제외 ── */
  const LEAVE_RE = /연차|반차|휴가|휴무|대체휴|당직|회식|점심|저녁|식사|외식|송년|동아리|동호회|모임|생일|병가|병원\s*(?:진료|예약|방문)|진료\s*예약|조퇴|외출|경조|인수인계|인계정보|(?<!근로자\s?|직원\s?|특수\s?|배치\s?)건강검진(?!\s*(?:대상|결과|실시|안내|계획))|청첩|돌잔치|조문/;
  const PHONE_RE = /\(?0\d{1,2}\)?[\s.-]\d{3,4}[\s.-]\d{4}/;
  const RANK = "프로|파트장|팀장|과장|차장|부장|대리|주임|사원|매니저|본부장|상무|전무|실장|센터장|지점장|소장|책임|선임|수석|사무관|감독관";
  /* 기관 · 부서 이름으로 끝나는 말 — [산업안전보건팀] 처럼 보낸 곳을 적은 머리표(사람 이름 머리표와 가른다) */
  const ORG_END = /(팀|파트|부|실|본부|서|청|처|사|원|과|단|센터|공사|협회|위원회|인사|총무|교육|점검|수검|공지|긴급|안내|훈련|회의|행사)$/;
  const PERSON_TAG = /^\[([가-힣]{2,4})\]/;
  const PERSON_HEAD = new RegExp("^[가-힣]{2,4}\\s*(?:" + RANK + ")님?(?:와|과|께|에게|의)?\\s");
  const PERSON_END = new RegExp("(?:^|[\\s(])[가-힣]{2,4}\\s*(?:" + RANK + ")님?(?:\\)|\\s*[-–:]|$)");
  const ASK_WORD = /문의|연락(?!\s*(?:체계|망|처))|여부\s*확인|확인\s*요망|전화|통화|ASAP/i;
  /* 근태 · 개인 → "근태 · 개인 일정", 할 일에 적은 사람 이름 · 연락처 메모 → "개인 메모", [dev] → "앱 개발" · 보고 대상이면 "" */
  function noise(x) {
    const t = clean(x.title);
    if (x.yellow || LEAVE_RE.test(t)) return "근태 · 개인 일정";
    if (/^\[\s*dev\s*\]/i.test(t)) return "앱 개발 메모";
    if (x.task) {
      const p = PERSON_TAG.exec(t);
      if (PHONE_RE.test(t) || (p && !ORG_END.test(p[1])) || (!x.star && (PERSON_HEAD.test(t) || PERSON_END.test(t))) || (!x.star && ASK_WORD.test(t))) return "개인 메모";
    }
    return "";
  }
  /* 업무이지만 임원 보고에는 과한 일상 관리 — 자리가 남아도 넣지 않는다 */
  const ROUTINE_RE = /엔진\s*오일|세차|주유|타이어|비품|소모품|사무용품|토너|프린터|복합기|간식|정수기/;
  const routine = (title) => ROUTINE_RE.test(clean(title));
  /* 서류 처리 말로 끝나는 이름(업로드 · 송부 · 회신 …) — 혼자 있으면 중요도를 낮추고, 다른 일정과 묶이면 그 건의 한 단계가 된다 */
  const CLERK_END = /(업로드|등재|송부|취합|확인|공유|코팅|정리|품의|접수|이송|전달|기록|관리대장\s*요청|실적\s*관리|실적관리|목표|회신|제출|기한|요청)$/;
  function clerical(title) { return CLERK_END.test(mainOf(title).replace(/\([^)]*\)/g, " ").replace(/[!.\s]+$/, "")); }

  /* ── 주제 ── */
  /* ' - ' · ' / ' 뒤는 덧붙인 말 — 앞부분이 이름이다 */
  const mainOf = (title) => clean(clean(title).split(/\s+[-–/]\s+/)[0]);
  /* 보낸 곳 머리표([TA] · [산업안전보건팀])는 빼고, 주제인 머리표([AEO])는 남긴다 */
  function dropOrg(s) {
    return clean(clean(s).replace(/^(?:\[([^\]]{1,20})\]\s*)+/, (m) => m.replace(/\[([^\]]*)\]/g, (z, a) => (isOrgTag(clean(a)) ? " " : a + " "))));
  }
  const isOrgTag = (a) => /^[A-Z]{2}$/.test(a) || /^(dev|IS)$/i.test(a) || (/[가-힣]$/.test(a) && ORG_END.test(a)) || /^OP\d/i.test(a) || /^(할 일|지적 조치)$/.test(a);
  /* 약어 가운데 주제가 되지 못하는 것 — 기관 · 지점 · 흔한 말 */
  const LAT_STOP = new Set(("tsa ta ka cy pa icn icnkf kf han hkg us eu korea china ppt pdf excel xls op gse etd xray x-ray cctv ed the of and to in on for w asap new line station check list checklist training "
    + "program project meeting audit self quarterly report update ver rev zoom on day it hr kick off test app web dashboard alarm aap agt gha rfc rkn uld mawb hawb").split(" "));
  /* 단계 · 흔한 업무 말 — 주제를 가릴 때 덜어 낸다(긴 말부터) */
  const GEN = ["국토교통부", "국토부", "서울지방항공청", "서항청", "서지항", "항공청", "국가정보원", "국정원", "경찰청", "경찰대", "소방서", "세관", "출입국", "산업안전보건팀", "화물서비스팀", "안전심사팀", "안전조사팀", "화물기", "안전보안파트", "인천화물팀", "프로에스콤", "인천공항", "에어제타", "협조요청서", "협조요청", "완료기한", "회신기한", "중간점검", "현장점검", "합동점검", "순회점검", "정기점검", "특별점검", "보안점검", "안전점검", "정기교육",
    "사전", "준비", "안내", "요청", "회신", "제출", "보고서", "보고", "결과", "완료", "기한", "실시", "시행", "참석", "참가", "확인", "검토", "의견", "업로드", "등록", "등재", "취합", "송부", "공유", "품의", "작성", "자료", "일정", "계획", "진행", "예정",
    "연기", "취소", "변경", "개최", "운영", "관리", "대응", "대비", "후속", "조치", "반영", "전파", "전달", "배포", "접수", "기록", "회의록", "회의", "미팅", "간담회", "교육", "훈련", "점검", "심사", "평가", "행사", "방문", "견학", "정기", "수시", "불시", "특별", "자체", "합동", "월간", "주간",
    /* 장소 · 시설 이름 — 장소만 같은 일은 같은 건이 아니다(셔터 고장과 터미널 견학) */
    "화물터미널", "여객터미널", "터미널", "화물청사", "공항청사", "청사", "수출동", "수입동", "사무실", "회의실", "주차장", "검색장", "작업장", "계류장", "창고",
    "연간", "분기별", "분기", "반기", "상반기", "하반기", "최종", "보완본", "보완", "증빙", "서류", "보안", "안전", "화물", "항공", "지점", "본부", "현장", "사업장", "담당자", "담당", "직원", "대상자", "대상", "목표", "관련", "강화", "개선", "추진", "프로그램", "시스템", "문서", "업무", "내용", "사항", "이행", "파트별", "부서별", "제반", "및", "건"]
    .sort((a, b) => b.length - a.length);
  const GEN_RE = new RegExp(GEN.join("|"), "g");
  /* 덜어 내면 뜻이 섞이는 말은 통째로 남긴다 */
  const KEEP = ["모의훈련", "관리감독자", "보안감독자", "개선조치", "시정조치", "협의체"], KEEP_RE = new RegExp(KEEP.join("|"), "g");
  /* 토씨 떼기 — 낱말의 끝 글자인 것(평가 · 회의 · 결과 · 실시 …)은 남긴다 */
  const KO_TAIL = /([가-힣]{2,})(?:에서의|에서|에게|으로|부터|까지|에|을|를|은|는|이|와|(?<![평인허증국])가|(?<![회협품건결합문])의|(?<![결성효])과|(?<![경통도])로|(?<![사전직])후|(?<![실수불전일표지게])시)(?=\s|$)/g;
  const KINDS = ["심사", "점검", "훈련", "평가", "교육", "면담"];
  const tpc = new Map();
  function topic(title) {
    const k = String(title == null ? "" : title);
    if (!tpc.has(k)) { if (tpc.size > 3000) tpc.clear(); tpc.set(k, topicOf(k)); }
    return tpc.get(k);
  }
  function topicOf(title) {
    const raw = dropOrg(title);
    const m = mainOf(raw);
    /* 괄호 안은 약어만(예: (CAP) · (TSA Upstream)), 풀어 쓴 말은 덧붙인 설명이라 뺀다 */
    const par = (m.match(/\(([^)]*)\)/g) || []).join(" ");
    const body = m.replace(/\([^)]*\)/g, " ");
    const lat = new Set();
    ((body + " " + par).match(/[A-Za-z][A-Za-z0-9+&]*(?:-[A-Za-z0-9]+)*/g) || []).forEach(w => {
      const k = w.toLowerCase();
      if (k.length >= 3 && !LAT_STOP.has(k) && !/^\d+$/.test(k)) lat.add(k);
    });
    const ko = body.replace(/['’`]?\d{2,4}\s*년(도|)?/g, " ").replace(/['’`]\d{2}\b/g, " ").replace(/\d+\s*(월|일|분기|차|건|회|명|호기?)\b/g, " ").replace(/\d+월/g, " ")
      .replace(/[A-Za-z0-9][A-Za-z0-9+&'.-]*/g, " | ").replace(KO_TAIL, "$1").replace(/[^가-힣|\s]/g, " ").replace(/\s+/g, "").replace(KEEP_RE, (w) => "|" + KEEP.indexOf(w) + "|").replace(GEN_RE, "|").replace(/\d+/g, (n) => KEEP[+n] || "");
    /* 주제 말이 하나도 없는 이름(예: 분기별 자체 보안점검)은 '주기 + 업무 종류'가 같을 때만 비슷하다고 본다 */
    const per = (body.match(/분기별?|반기|월간|연간|상반기|하반기/) || [""])[0].slice(0, 2), kind = KINDS.find(k => body.indexOf(k) >= 0) || "";
    return { lat, ko: ko.split("|").filter(x => x.length >= 2), pk: per && kind ? per + kind : "" };
  }
  function lcs(a, b) {
    let best = 0, prev = new Array(b.length + 1).fill(0);
    for (let i = 1; i <= a.length; i++) {
      const cur = [0];
      for (let j = 1; j <= b.length; j++) { cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : 0; if (cur[j] > best) best = cur[j]; }
      prev = cur;
    }
    return best;
  }
  /* 같은 주제인가 — 0 아님 · 1 비슷(가까운 날짜일 때만) · 2 확실. 약어가 같거나, 덜어 낸 우리말 주제가 길게 겹칠 때 */
  function same(a, b) {
    let s = 0;
    a.lat.forEach(w => { if (b.lat.has(w)) s = Math.max(s, w.length >= 5 ? 2 : 1); });
    a.ko.forEach(x => b.ko.forEach(y => {
      const n = lcs(x, y), k = Math.min(x.length, y.length);
      if (n >= 5 || (n >= 4 && n / k >= 0.99)) s = 2;
      else if (n >= 4 && n / k >= 0.75) s = Math.max(s, 1);
      else if (n >= 3 && n === x.length && n === y.length && (a.ko.length === 1 || b.ko.length === 1)) s = 2;
    }));
    if (s < 2 && a.ko.length && a.ko.join("").length >= 4 && a.ko.join("|") === b.ko.join("|")) s = 2;
    if (!s && !a.ko.length && !b.ko.length && !a.lat.size && !b.lat.size && a.pk && a.pk === b.pk) s = 1;
    return s;
  }

  /* ── 묶기 ── node = { k 열쇠, title, s, e(날짜 번호), src, g(같으면 무조건 한 건 — 한 수검의 지적 조치), per(되풀이 일정) } → [{ lead, mem[] }](둘 이상만) */
  const GAP = 24, NEAR = 10, SOON = 4;
  /* 달마다 · 분기마다 하는 같은 이름의 회의 · 점검은 회차마다 다른 건 — 준비 · 결과처럼 단계가 다를 때만 넓게 본다 */
  const PER_RE = /(?:^|[\s\[(])\d{1,2}\s*월(?=[\s\])]|분|$)|월간|매월|매주|주간|분기|반기/, STEP_RE = /결과|보고|보완|준비|사전|자료|안내/;
  const gap = (a, b) => Math.max(0, a.s > b.e ? a.s - b.e : b.s > a.e ? b.s - a.e : 0);
  /* 대표 고르기 — 서류 처리보다 행사 · 점검 자체, 회의보다 본 행사, 할 일보다 일정. 이름 · 날짜로만 정해 주가 바뀌어도 그대로 */
  const EVENT_A = /점검|심사|훈련|협의회|협의체|행사|웨비나|방문|견학|평가|실시|운영|시행|캠페인|개정|제정|설치|도입|구축/, EVENT_B = /회의|교육|미팅|설명회|간담회/;
  const weight = (n) => (clerical(n.title) ? 0 : 10) + (EVENT_A.test(n.title) ? 6 : EVENT_B.test(n.title) ? 3 : 0) + (n.src === "sched" ? 3 : n.src === "learn" ? 1 : 0) + (n.e > n.s ? 2 : 0) + (/결과|보고|보완|준비/.test(n.title) ? -3 : 0) + (/연기|취소/.test(n.title) ? -8 : 0);
  function cluster(nodes, opt) {
    const join = (opt && opt.join) || {}, split = (opt && opt.split) || new Set();
    const N = nodes.filter(n => !split.has(n.k)).map(n => Object.assign({}, n, { tp: topic(n.title), w: weight(n), per: !!n.per || PER_RE.test(n.title), step: clerical(n.title) || STEP_RE.test(n.title) }));
    /* 확실한 것(2)은 묶인 누구와 같아도, 비슷한 것(1)은 대표와 같고 열흘 안일 때만 */
    const link = (a, b, isLead) => {
      if (a.g || b.g) return !!a.g && a.g === b.g;
      const v = same(a.tp, b.tp), d = gap(a, b);
      if (!v) return false;
      if ((a.per || b.per) && !a.step && !b.step && d > SOON) return false;
      return v === 2 ? d <= GAP : isLead && d <= NEAR;
    };
    const by = new Map(N.map(n => [n.k, n]));
    const used = new Set(), out = [];
    const take = (lead, extra) => {
      const mem = [lead];
      used.add(lead.k);
      (extra || []).forEach(n => { if (!used.has(n.k)) { used.add(n.k); mem.push(n); } });
      for (let hop = 0; hop < 2; hop++) {
        N.forEach(n => {
          if (used.has(n.k) || join[n.k]) return;
          if (mem.some(m => link(m, n, m === lead))) { used.add(n.k); mem.push(n); }
        });
      }
      if (mem.length > 1) out.push({ lead, mem: mem.sort((a, b) => a.s - b.s || a.e - b.e || b.w - a.w) });
    };
    /* 손으로 합친 것 먼저 */
    const man = new Map();
    Object.keys(join).forEach(k => { const L = by.get(join[k]), n = by.get(k); if (!n) return; const id = L ? L.k : join[k]; if (!man.has(id)) man.set(id, []); man.get(id).push(n); });
    man.forEach((ns, id) => { const L = by.get(id) || ns[0]; if (!used.has(L.k)) take(L, ns); });
    N.slice().sort((a, b) => b.w - a.w || a.s - b.s || (a.k < b.k ? -1 : 1)).forEach(n => { if (!used.has(n.k)) take(n); });
    return out;
  }

  /* ── 건 이름 ── 대표 일정 이름에서 보낸 곳 머리표 · 끝의 서류 말 · 군더더기를 덜어 낸다. 약어만 같고 내용이 여럿이면 '약어 + 업무 종류' */
  const TAIL_RE = /\s*(?:안내|요청|회신|제출|업로드|송부|공유|취합|품의|접수|확인|완료|기한|목표|실시|참석)\s*$/;
  function shortTitle(title) {
    let t = mainOf(dropOrg(title)).replace(/\((?:연기|취소|완료|안)\)/g, " ").replace(/[!]+/g, "").replace(/['’`](\d{2})년/g, "20$1년");
    t = clean(t);
    if (t.length > 34) t = clean(t.replace(/\([^)]*\)/g, " "));
    for (let i = 0; i < 4; i++) { const n = clean(t.replace(TAIL_RE, "")); if (n === t || n.replace(/\s/g, "").length < 5) break; t = n; }
    return t;
  }
  function caseTitle(lead, mem) {
    const tps = mem.map(m => m.tp || topic(m.title));
    const lat = Array.from(tps[0].lat).concat(...tps.slice(1).map(x => Array.from(x.lat))).find(w => tps.every(x => x.lat.has(w)));
    if (lat && mem.length >= 3) {
      const ks = KINDS.filter(k => mem.some(m => m.title.indexOf(k) >= 0));
      if (ks.length >= 2 && new Set(tps.map(x => x.ko.join("|"))).size >= 3) {
        const up = (new RegExp(lat.replace(/[+&-]/g, "\\$&"), "i").exec(mem.map(m => m.title).join(" ")) || [lat])[0];
        return { t: up + " " + (ks[0] === "심사" ? "심사" : ks.slice(0, 2).join(" · ")) + " 대응", own: false, lat: up };
      }
    }
    const t = shortTitle(lead.title), q = t.replace(/\s/g, "");
    if (q.length > 6) return { t, own: true, lat: "" };
    /* 대표 이름이 너무 짧으면(시정조치 · 위험성 평가) 묶인 이름에서 앞말까지 붙은 것을 쓴다 */
    const re = new RegExp("^.*?" + Array.from(q).map(c => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*"));
    return { t: mem.map(m => clean((re.exec(shortTitle(m.title)) || [""])[0])).filter(x => x && x.length <= 24).sort((a, b) => b.length - a.length)[0] || t, own: false, lat: "" };
  }
  /* 보고서 제목 — 보낸 곳 머리표([TA] · [산업안전보건팀]) · 끝의 안내 · 요청 · 확인 · 기한 · (2차) · 느낌표를 덜어 '무슨 일'만 남긴다 */
  function execTitle(title) {
    let t = clean(dropOrg(title).replace(/[!]+/g, "").replace(/(^|\s)['’`](\d{2})년/g, "$120$2년"));
    if (!t) return clean(title);
    for (let i = 0; i < 3; i++) {
      const n = clean(t.replace(/\s*\(\s*\d+\s*차\s*\)\s*$/, "").replace(/\s+(?:안내|요청|확인|요망|목표|(?:완료|회신|제출)\s*기한|기한)\s*$/, ""));
      if (n === t || n.replace(/\s/g, "").length < 6) break;
      t = n;
    }
    return t;
  }
  /* 칸에 실린 단계에 맞춘 이름 — 본 일정 앞 단계만 있으면 '준비', 뒤 단계만 있으면 '결과 보고 · 후속 조치' */
  function phaseTitle(t, when, names) {
    if (when === "pre") return /준비|대응|조치|계획|공유$/.test(t) ? t : t + " 준비";
    if (when !== "post" || /(?:대응|조치|개선|결과|보고|기록|개정|운영)$/.test(t)) return t;
    return t + (names.some(x => /결과|보고/.test(x)) ? " 결과 보고" : " 후속 조치");
  }
  /* 단계 한 줄 — 머리표 · 덧붙인 말 · 느낌표를 덜고, 건 이름에 이미 있는 앞 약어는 뺀다 */
  function stepText(title, lat) {
    const d = dropOrg(title), m = mainOf(d);
    let t = clean((m.replace(/\s/g, "").length <= 6 ? d : m).replace(/\s*@\s*[^@]{1,30}$/, "").replace(/[!?]+/g, "").replace(/(?:^|\s)['’`](\d{2})년/g, " 20$1년"));
    if (lat && t.toLowerCase().indexOf(String(lat).toLowerCase()) === 0) { const r = clean(t.slice(lat.length).replace(/^[\s\-–:·]+/, "")); if (r.length >= 4) t = r; }
    const n = clean(t.replace(/\s*(?:목표|요망|확인|바람)\s*$/, ""));
    return n.length >= 4 ? n : t;
  }
  /* 같은 날의 같은 일을 일정 · 할 일에 두 번 적은 것 */
  function twin(a, b) {
    const x = topic(a), y = topic(b), i = x.ko.join(""), j = y.ko.join("");
    return !!i && !!j && lcs(i, j) >= Math.min(4, i.length, j.length) && clerical(a) === clerical(b) || clean(a) === clean(b) || (!!i && i === j);
  }

  window.SemisWeekCase = { LEAVE_RE, noise, routine, clerical, mainOf, dropOrg, topic, lcs, same, cluster, shortTitle, caseTitle, execTitle, phaseTitle, stepText, twin, weight, GAP };
})();
