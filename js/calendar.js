/* 일정관리 캘린더 — 일/주/2주/월/년 보기, 반복 일정(회차별 완료), 리마인더, 구글캘린더 표시, 포인터 드래그 이동.
   점검·수검 연동 일정은 그릴 때마다 각 모듈에서 받아 함께 표시만 한다(저장 안 함). */

/* 일정 레코드: { id, title, memo, memoHtml?, start, end, allDay, time, timeEnd, color, done, assignee, vehicle, room,
   reminders[], repeat?: { freq: none|daily|weekly|2week|monthly|yearly, until }, doneFrom?, doneDates?[], undoneDates?[],
   gcalId?, priv?, owner?(계정 origId), autoDefer?, autoExtend?, autoRolledAt? } */
"use strict";

(() => {
  const { $, $$, esc, toast, openModal, closeModal, confirmModal } = SeMIS;
  const D = () => SeMIS.data;
  const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  /* ── 날짜 유틸 ── */
  const p2 = (n) => String(n).padStart(2, "0");
  const toISO = (d) => d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
  const fromISO = (s) => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); };
  const todayISO = () => toISO(new Date());
  const addDays = (iso, n) => { const d = fromISO(iso); d.setDate(d.getDate() + n); return toISO(d); };
  const diffDays = (a, b) => Math.round((fromISO(b) - fromISO(a)) / 86400000);
  const startOfWeek = (iso) => addDays(iso, -fromISO(iso).getDay()); // 일요일 시작
  /* 주 보기는 월화수 / 목금토 / 일 세 줄이라 월요일에 시작 — 월 · 2주 보기는 일요일 시작 그대로 */
  const startOfWeekMon = (iso) => addDays(iso, -((fromISO(iso).getDay() + 6) % 7));
  const DOW = ["일", "월", "화", "수", "목", "금", "토"];
  const dowName = (iso) => DOW[fromISO(iso).getDay()];

  /* ── 색상 팔레트 ── */
  /* 12색: 색차 ΔE2000 ≥ 18, 글자 대비 ≥ 4.5:1. 선택지에서 뺀 id(lime·amber·indigo)는 COLOR_ALIAS로 가까운 색에 그린다 */
  const COLORS = [
    { id: "red",    label: "빨강" }, { id: "orange", label: "주황" },
    { id: "yellow", label: "노랑" }, { id: "green",  label: "초록" },
    { id: "teal",   label: "청록" }, { id: "sky",    label: "하늘" },
    { id: "blue",   label: "파랑" }, { id: "purple", label: "보라" },
    { id: "pink",   label: "분홍" }, { id: "rose",   label: "연분홍" },
    { id: "brown",  label: "갈색" }, { id: "gray",   label: "회색" }
  ];
  const COLOR_ALIAS = { lime: "green", amber: "orange", indigo: "blue" };
  const pickColor = (c) => COLOR_ALIAS[c] || (COLORS.some(x => x.id === c) ? c : "blue");

  /* ── 담당자 ── */
  /* 목록은 데이터(DATA.assignees, 시스템 설정 › 담당자 관리)에 있다. 목록에 없는 이름도 자유 입력 가능 */
  const team = () => SeMIS.assignees();
  const memberOf = (name) => team().find(t => t.name === name);
  const tagOf = (name) => {
    if (!name) return "";
    const m = memberOf(name);
    return m ? m.short : name.slice(0, 1);
  };
  /* 여러 담당자는 ", " 로 이어 붙인 한 문자열(e.assignee)로 저장 — 검색·대시보드·ICS 등 문자열 소비처와 호환 */
  const splitNames = (v) => String(v == null ? "" : v).split(/\s*[,、·]\s*/).map(x => x.trim()).filter(Boolean);
  const joinNames = (arr) => Array.from(new Set((arr || []).map(x => String(x).trim()).filter(Boolean))).join(", ");
  const namesOf = (e) => splitNames(e && e.assignee);
  const hasName = (e, name) => namesOf(e).indexOf(name) >= 0;
  /* 일정 칩에 붙는 약칭 태그 — 2명까지 표시하고 그 이상은 +N */
  function tagsOf(v) {
    const ns = splitNames(v);
    if (!ns.length) return "";
    const head = ns.slice(0, 2).map(tagOf).join("·");
    return ns.length > 2 ? head + "+" + (ns.length - 2) : head;
  }
  /* 담당자 이름 앞 아이콘까지 붙인 표시용 문자열 */
  function namesHTML(v, sep) {
    return splitNames(v).map(n => {
      const m = memberOf(n);
      return (m ? m.emoji + " " : "") + esc(n);
    }).join(sep || ", ");
  }

  /* ── 반복 일정 ── */
  const REPEAT_DEFS = [
    { id: "none",    label: "반복 안 함" },
    { id: "daily",   label: "매일" },
    { id: "weekly",  label: "매주" },
    { id: "2week",   label: "2주마다" },
    { id: "monthly", label: "매월 (같은 날짜)" },
    { id: "monthlyNth", label: "매월 (요일 기준)" },
    { id: "quarterly", label: "매분기 (같은 날짜)" },
    { id: "quarterlyNth", label: "매분기 (요일 기준)" },
    { id: "yearly",  label: "매년" }
  ];
  const isRepeat = (e) => !!(e && e.repeat && e.repeat.freq && e.repeat.freq !== "none");

  /* 매월 요일 기준 — repeat { nth: 1~4 | -1(마지막), dow: 0(일)~6(토) }. '첫째 주 목요일' = 그 달의 첫 번째 목요일
     (대형마트 '둘째 · 넷째 주 일요일' 휴무와 같은 셈법). 모든 달에 회차가 하나씩 있다 */
  const NTH_DEFS = [
    { id: 1, label: "첫째 주" }, { id: 2, label: "둘째 주" }, { id: 3, label: "셋째 주" },
    { id: 4, label: "넷째 주" }, { id: -1, label: "마지막 주" }
  ];
  /* 달 단위 반복 — 같은 날짜(monthly · quarterly) / 요일 기준(…Nth). 분기 = 첫 회차의 달부터 3개월마다 */
  const MONTH_STEP = { monthly: 1, monthlyNth: 1, quarterly: 3, quarterlyNth: 3 };
  const freqOf = (e) => (e && e.repeat && e.repeat.freq) || "none";
  const monthStep = (e) => MONTH_STEP[freqOf(e)] || 0;
  const isNthId = (f) => f === "monthlyNth" || f === "quarterlyNth";
  const isNthFreq = (e) => isNthId(freqOf(e));
  const daysIn = (y, m) => new Date(y, m, 0).getDate();               // m = 1~12
  /* y년 m월(1~12, 범위를 넘으면 해를 넘김)의 nth번째 dow 요일 */
  function nthDate(y, m, nth, dow) {
    const d0 = new Date(y, m - 1, 1);
    y = d0.getFullYear(); m = d0.getMonth() + 1;
    if (nth === -1) {
      const last = daysIn(y, m);
      return y + "-" + p2(m) + "-" + p2(last - ((new Date(y, m - 1, last).getDay() - dow + 7) % 7));
    }
    return y + "-" + p2(m) + "-" + p2(1 + ((dow - d0.getDay() + 7) % 7) + (nth - 1) * 7);
  }
  /* 날짜가 그 달의 몇째 요일인지 — nth 1~5, last = 그 달 마지막 그 요일 */
  function nthInfo(iso) {
    const d = fromISO(iso), day = d.getDate();
    return { nth: Math.ceil(day / 7), last: day + 7 > daysIn(d.getFullYear(), d.getMonth() + 1), dow: d.getDay() };
  }
  /* 날짜로 규칙 만들기 — 다섯째는 마지막, preferLast 면 마지막 주 안의 날짜를 '마지막'으로 */
  function nthRuleOf(iso, preferLast) {
    const i = nthInfo(iso);
    return { nth: (i.nth === 5 || (preferLast && i.last)) ? -1 : i.nth, dow: i.dow };
  }
  /* 저장값이 틀리면 시작일로 대신 */
  function nthRule(e) {
    const r = (e && e.repeat) || {};
    const nth = Number(r.nth), dow = Number(r.dow);
    if (NTH_DEFS.some(x => x.id === nth) && Number.isInteger(dow) && dow >= 0 && dow <= 6) return { nth, dow };
    return nthRuleOf(e.start);
  }
  const monthIdx = (iso) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
  const nthAt = (mi, r) => nthDate(Math.floor(mi / 12), (mi % 12) + 1, r.nth, r.dow);
  /* iso 와 같거나 뒤의 첫 회차 */
  function nthOnOrAfter(iso, r) {
    const d = nthAt(monthIdx(iso), r);
    return d >= iso ? d : nthAt(monthIdx(iso) + 1, r);
  }
  const nthLabel = (r) => (NTH_DEFS.find(x => x.id === r.nth) || NTH_DEFS[0]).label + " " + DOW[r.dow] + "요일";
  /* 첫 회차 — 시작일이 규칙에 맞지 않으면(다른 경로로 바뀐 경우) 그 뒤 첫 회차 */
  const firstOcc = (e) => isNthFreq(e) ? nthOnOrAfter(e.start, nthRule(e)) : e.start;
  /* 분기 반복이 도는 달 — 예: 첫 회차가 3월이면 3·6·9·12월 */
  const quarterMonths = (e) => {
    const b = monthIdx(firstOcc(e)) % 12;
    return [0, 3, 6, 9].map(k => (b + k) % 12 + 1).sort((x, y) => x - y).join("·") + "월";
  };

  const repeatLabel = (e) => {
    if (!isRepeat(e)) return "";
    const f = freqOf(e), def = REPEAT_DEFS.find(r => r.id === f);
    const base = f === "monthlyNth" ? "매월 " + nthLabel(nthRule(e))
      : f === "quarterlyNth" ? "매분기 " + nthLabel(nthRule(e)) + " (" + quarterMonths(e) + ")"
      : f === "quarterly" ? "매분기 " + Number(e.start.slice(8, 10)) + "일 (" + quarterMonths(e) + ")"
      : (def ? def.label : f);
    return base + (e.repeat.until ? " (" + e.repeat.until + "까지)" : "");
  };

  /* 규칙만으로 본 회차(제외 날짜 · 휴일 미루기 전) — 특정 일자(iso)를 덮는 회차의 시작일 (없으면 null) */
  function baseOccursOn(e, iso) {
    const dur = diffDays(e.start, e.end || e.start);
    if (!isRepeat(e)) return (e.start <= iso && iso <= (e.end || e.start)) ? e.start : null;
    if (iso < e.start) return null;
    const until = e.repeat.until || "";
    const valid = (occ) =>
      occ >= e.start && (!until || occ <= until) && iso >= occ && diffDays(occ, iso) <= dur ? occ : null;
    const freq = e.repeat.freq;
    if (freq === "daily") {
      let occ = (until && until < iso) ? until : iso;
      if (occ < e.start) occ = e.start;
      return valid(occ);
    }
    if (freq === "weekly" || freq === "2week") {
      const step = freq === "weekly" ? 7 : 14;
      const k = Math.floor(diffDays(e.start, iso) / step);
      for (let kk = k; kk >= 0 && kk >= k - Math.ceil((dur + 1) / step); kk--) {
        const r = valid(addDays(e.start, kk * step));
        if (r) return r;
      }
      return null;
    }
    const step = monthStep(e);
    if (step) {                                                     // 달 단위(매월 · 매분기)
      const nth = isNthFreq(e), r = nth ? nthRule(e) : null;
      const base = monthIdx(firstOcc(e)), day = Number(e.start.slice(8, 10)), mi = monthIdx(iso);
      for (let off = 0; off <= Math.ceil(dur / 28) + 1; off++) {     // 여러 날 일정은 앞 회차가 덮을 수 있음
        const m = mi - off;
        if (m < base) break;
        if ((m - base) % step) continue;
        const y = Math.floor(m / 12), mm = m % 12 + 1;
        if (!nth && day > daysIn(y, mm)) continue;                  // 그 날짜가 없는 달은 건너뜀
        const v = valid(nth ? nthAt(m, r) : y + "-" + p2(mm) + "-" + p2(day));
        if (v) return v;
      }
      return null;
    }
    if (freq === "yearly") {
      const md = e.start.slice(5);
      for (const off of [0, -1]) {
        const occ = (Number(iso.slice(0, 4)) + off) + "-" + md;
        if (toISO(fromISO(occ)) !== occ) continue; // 2/29 등 없는 날짜
        const r = valid(occ);
        if (r) return r;
      }
      return null;
    }
    return null;
  }

  /* fromIso 이후(진행 중 포함) 가장 가까운 occurrence */
  function nextOccurrence(e, fromIso, horizon) {
    const dur = diffDays(e.start, e.end || e.start);
    if (!isRepeat(e))
      return (e.end || e.start) >= fromIso ? { start: e.start, end: e.end || e.start } : null;
    const H = horizon || 400;
    for (let d = 0; d <= H; d++) {
      const occ = occursOn(e, addDays(fromIso, d));
      if (occ) return { start: occ, end: addDays(occ, dur) };
    }
    return null;
  }

  /* 반복 회차 열거(start 기준 스텝 전개) */
  function stepOccurrence(e, occ) {
    const freq = e.repeat.freq;
    if (freq === "daily")  return addDays(occ, 1);
    if (freq === "weekly") return addDays(occ, 7);
    if (freq === "2week")  return addDays(occ, 14);
    const step = monthStep(e);
    if (step) {
      if (isNthFreq(e)) return nthAt(monthIdx(occ) + step, nthRule(e));
      const day = Number(e.start.slice(8, 10));
      let m = monthIdx(occ);
      for (let k = 0; k < 60; k++) {                       // 해당 날짜가 없는 달은 건너뜀
        m += step;
        const y = Math.floor(m / 12), mm = m % 12 + 1;
        if (day <= daysIn(y, mm)) return y + "-" + p2(mm) + "-" + p2(day);
      }
      return null;
    }
    if (freq === "yearly") {
      const md = e.start.slice(5);
      let y = Number(occ.slice(0, 4));
      for (let k = 0; k < 12; k++) {                        // 2/29 등 없는 해는 건너뜀
        y++;
        const cand = y + "-" + md;
        if (toISO(fromISO(cand)) === cand) return cand;
      }
      return null;
    }
    return null;
  }

  /* 규칙만으로 본 [fromIso, toIso] 구간의 회차 시작일 (유한, cap = 첫 회차부터 센 반복 수 한도) */
  function baseStarts(e, fromIso, toIso, cap) {
    const out = [];
    if (!e || !toIso || toIso < fromIso) return out;
    if (!isRepeat(e)) {
      if (e.start >= fromIso && e.start <= toIso) out.push(e.start);
      return out;
    }
    const lim = cap || 3000;
    const until = e.repeat.until || "";
    let occ = firstOcc(e), n = 0;
    while (occ && occ <= toIso && (!until || occ <= until) && n++ < lim) {
      if (occ >= fromIso) out.push(occ);
      occ = stepOccurrence(e, occ);
    }
    return out;
  }

  /* ── 회차 빼기 · 휴일 미루기 ── */
  /* repeat.exDates[] = 뺀 회차(이 회차만 삭제 · 이 회차만 옮기기). repeat.shift = 휴일이면 다음 평일로.
     휴일 = 법정 공휴일(아래 표) · '전사 공동 연차/휴일' 일정 · 그 일정 담당자의 연차 · 휴가 · 휴무 일정(반차 제외) */
  const HOLIDAYS = {
    /* 우주항공청 2027년 월력요항(2026-06-29) — 노동절 · 제헌절 공휴일, 대체공휴일 7일 포함. 해마다 월력요항이 나오면 한 줄 */
    2027: ["01-01", "02-06", "02-07", "02-08", "02-09", "03-01", "05-01", "05-03", "05-05", "05-13", "06-06", "07-17", "07-19",
      "08-15", "08-16", "09-14", "09-15", "09-16", "10-03", "10-04", "10-09", "10-11", "12-25", "12-27"]
  };
  const isHoliday = (iso) => { const l = HOLIDAYS[iso.slice(0, 4)]; return !!(l && l.indexOf(iso.slice(5)) >= 0); };
  const SHIFT_MAX = 6;
  const exOf = (e) => (e && e.repeat && Array.isArray(e.repeat.exDates)) ? e.repeat.exDates : [];
  const hasShift = (e) => !!(isRepeat(e) && e.repeat.shift);
  const COMPANY_OFF = /전사\s*공동|공동\s*(연차|휴일|휴무|휴가)|전사\s*(휴일|휴무|휴가)/;
  const LEAVE = /연차|휴가|휴무|공가|병가/;
  /* x 가 names(담당자) 에게 쉬는 날인 일정인지 — 담당자 없는 전사 공동이면 누구에게나,
     담당자가 있으면('○○ 전사 공동연차') 그 사람의 연차로만 본다 */
  function isLeaveFor(x, names) {
    const t = String((x && x.title) || "");
    if (COMPANY_OFF.test(t) && !namesOf(x).length) return true;
    if (!LEAVE.test(t) || /반차|반가/.test(t) || !names.length) return false;
    return namesOf(x).some(n => names.indexOf(n) >= 0) || names.some(n => t.indexOf(n) >= 0);
  }
  /* d 가 e 에게 쉬는 날인지 — 첫날(규칙이 정한 날)은 주말이어도 일부러 정한 날로 본다 */
  function dayOff(e, d, first) {
    const w = fromISO(d).getDay();
    if (!first && (w === 0 || w === 6)) return true;
    if (isHoliday(d)) return true;
    const names = namesOf(e);
    return (D().schedules || []).some(x => x && x !== e && !hasShift(x) && isLeaveFor(x, names)
      && (isRepeat(x) ? !!baseOccursOn(x, d) : x.start <= d && d <= (x.end || x.start)));
  }
  /* 휴일이면 다음 평일 — 일주일 안에 없으면 회차를 잃지 않도록 규칙이 정한 날 그대로 */
  function shiftOf(e, b) {
    let d = b;
    for (let k = 0; k <= SHIFT_MAX; k++, d = addDays(d, 1)) if (!dayOff(e, d, k === 0)) return d;
    return b;
  }

  function occursOn(e, iso) {
    if (!isRepeat(e)) return baseOccursOn(e, iso);
    const ex = exOf(e);
    if (!hasShift(e)) { const o = baseOccursOn(e, iso); return o && ex.indexOf(o) < 0 ? o : null; }
    const dur = diffDays(e.start, e.end || e.start);
    const bs = baseStarts(e, addDays(iso, -(dur + SHIFT_MAX)), iso);
    for (let i = bs.length - 1; i >= 0; i--) {
      const sd = shiftOf(e, bs[i]);
      if (sd && sd <= iso && iso <= addDays(sd, dur) && ex.indexOf(sd) < 0 && ex.indexOf(bs[i]) < 0) return sd;
    }
    return null;
  }
  function occurrenceStarts(e, fromIso, toIso, cap) {
    if (!isRepeat(e) || !toIso || toIso < fromIso) return baseStarts(e, fromIso, toIso, cap);
    const ex = exOf(e);
    if (!hasShift(e)) return baseStarts(e, fromIso, toIso, cap).filter(d => ex.indexOf(d) < 0);
    const out = [];
    baseStarts(e, addDays(fromIso, -SHIFT_MAX), toIso, cap).forEach(b => {
      const sd = shiftOf(e, b);
      if (sd && sd >= fromIso && sd <= toIso && ex.indexOf(sd) < 0 && ex.indexOf(b) < 0 && out.indexOf(sd) < 0) out.push(sd);
    });
    return out;
  }
  /* 보이는 회차 occ 의 규칙상 날짜(휴일 미루기 전) */
  function baseOf(e, occ) {
    if (!hasShift(e)) return occ;
    const bs = baseStarts(e, addDays(occ, -SHIFT_MAX), occ);
    for (let i = bs.length - 1; i >= 0; i--) if (shiftOf(e, bs[i]) === occ) return bs[i];
    return occ;
  }
  /* 처음 보이는 회차 */
  const firstShown = (e) => (isRepeat(e) ? occurrenceStarts(e, e.start, addDays(e.start, 800), 400)[0] : e.start) || e.start;

  /* ── 회차별 완료 ── */
  /* 반복 일정은 마스터 1건이라 완료 상태를 겹쳐 둔다:
     done(전체 기준선) · doneFrom(그 날 이후 기준선) · doneDates[](개별 완료) · undoneDates[](기준선 개별 해제)
     판정 우선순위: undoneDates > doneDates > done > doneFrom */
  const dList = (e, k) => (Array.isArray(e[k]) ? e[k] : []);
  function occDone(e, occIso) {
    if (!e) return false;
    if (!isRepeat(e)) return !!e.done;
    const iso = occIso || e.start;
    if (dList(e, "undoneDates").indexOf(iso) >= 0) return false;
    if (dList(e, "doneDates").indexOf(iso) >= 0) return true;
    if (e.done) return true;
    return !!(e.doneFrom && iso >= e.doneFrom);
  }

  const DONE_SCOPES = [
    { id: "one",    label: "이 일정만" },
    { id: "future", label: "이후의 일정 모두" },
    { id: "all",    label: "전체 일정" }
  ];
  const uniqSort = (a) => Array.from(new Set(a)).sort().slice(0, 2000);

  /* scope: one | future | all, flag: true(완료) / false(해제) — 저장·렌더 포함 */
  function setOccDone(id, occIso, scope, flag) {
    const e = D().schedules.find(x => x.id === id);
    if (!e) return false;
    applyOccDone(e, occIso, scope, flag);
    SeMIS.save(); SeMIS.renderView();
    return true;
  }

  /* 순수 변경(저장/렌더 없음) */
  function applyOccDone(e, occIso, scope, flag) {
    if (!e) return false;
    flag = !!flag;
    if (!isRepeat(e)) {
      e.done = flag;
      e.doneDates = []; e.undoneDates = []; e.doneFrom = "";
      return true;
    }
    const iso = /^\d{4}-\d{2}-\d{2}$/.test(String(occIso)) ? occIso : e.start;
    let dl = dList(e, "doneDates").slice();
    let ul = dList(e, "undoneDates").slice();
    if (scope === "all") {
      e.done = flag; e.doneFrom = ""; dl = []; ul = [];
    } else if (scope === "future") {
      if (flag) {
        e.doneFrom = (e.doneFrom && e.doneFrom < iso) ? e.doneFrom : iso;
        dl = dl.filter(d => d < iso);                       // 이후는 기준선이 덮음
        ul = ul.filter(d => d < iso);
      } else {
        // 과거 완료 상태는 개별 목록으로 보존한 뒤 기준선 해제
        const past = occurrenceStarts(e, e.start, addDays(iso, -1)).filter(d => occDone(e, d));
        e.done = false; e.doneFrom = "";
        dl = past; ul = [];
      }
    } else {                                                // one
      if (flag) { dl.push(iso); ul = ul.filter(d => d !== iso); }
      else      { ul.push(iso); dl = dl.filter(d => d !== iso); }
    }
    e.doneDates = uniqSort(dl);
    e.undoneDates = uniqSort(ul);
    return true;
  }

  /* 완료 상태 저장값이 start 이동에 따라 어긋나지 않도록 함께 시프트 */
  function shiftDoneMarks(e, delta) {
    if (!delta) return;
    const sh = (arr) => uniqSort(dList(e, arr).map(d => addDays(d, delta)));
    e.doneDates = sh("doneDates");
    e.undoneDates = sh("undoneDates");
    if (e.doneFrom) e.doneFrom = addDays(e.doneFrom, delta);
    if (exOf(e).length) e.repeat = Object.assign({}, e.repeat, { exDates: uniqSort(exOf(e).map(d => addDays(d, delta))) });
  }
  function clearDoneMarks(e) { e.doneDates = []; e.undoneDates = []; e.doneFrom = ""; }

  /* fromIso 이후 완료되지 않은 가장 가까운 occurrence */
  function nextOpenOccurrence(e, fromIso, horizon) {
    const dur = diffDays(e.start, e.end || e.start);
    if (!isRepeat(e)) return nextOccurrence(e, fromIso, horizon);
    const H = horizon || 400;
    for (let d = 0; d <= H; d++) {
      const occ = occursOn(e, addDays(fromIso, d));
      if (occ && !occDone(e, occ)) return { start: occ, end: addDays(occ, dur) };
    }
    return null;
  }

  /* ── 개인 일정(나에게만 보이기) ── */
  /* 소유 기준은 계정 origId(계정명이 바뀌어도 유지). 같은 계정을 쓰는 사람끼리는 서로 보인다. owner 없는 데이터는 공개로 취급 */
  function meKey() {
    const u = (SeMIS && SeMIS.user) || null;
    return u ? String(u.origId || u.id || "") : "";
  }
  function canSeePriv(e) {
    if (!e || !e.priv || !e.owner) return true;
    return String(e.owner) === meKey();
  }
  const isMinePriv = (e) => !!(e && e.priv && String(e.owner || "") === meKey());

  /* ── 자동 연기 / 자동 연장 ── */
  /* autoDefer: 종료일까지 완료 못하면 시작·종료일을 하루씩 미룸(기간 유지). autoExtend: 종료일만 하루씩 늘림.
     며칠 뒤 접속해도 누적 결과(종료일 = 오늘)로 한 번에 보정. 반복 일정·완료 일정·기한이 남은 일정은 대상 아님 */
  function autoRollOne(e, today) {
    if (!e || isRepeat(e)) return 0;
    if (!e.autoDefer && !e.autoExtend) return 0;
    if (e.done) return 0;
    const end = e.end || e.start;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(end)) || end >= today) return 0;
    const delta = diffDays(end, today);
    if (e.autoDefer) { e.start = addDays(e.start, delta); e.end = today; }
    else { e.end = today; }
    e.autoRolledAt = today;
    return delta;
  }
  /* 전체 일정 일괄 적용 — 변경분이 있을 때만 저장. 반환값 = 변경된 일정 수 */
  function runAutoRoll(todayIso) {
    const today = /^\d{4}-\d{2}-\d{2}$/.test(String(todayIso)) ? todayIso : todayISO();
    let n = 0;
    (D().schedules || []).forEach(e => {
      if (autoRollOne(e, today)) { n++; try { backSyncInsp(e); } catch (err) {} }
    });
    if (n) SeMIS.save();
    return n;
  }
  /* 편집 권한이 있는 접속자만 갱신(열람 전용 계정은 공용 데이터 변경 금지).
     잠자기에서 막 깨어나 서버 값을 아직 다시 받지 못한 화면은 미룬다(낡은 데이터로 저장 방지) */
  function autoRollIfAllowed() {
    try {
      if (window.SemisSync && typeof SemisSync.isStale === "function" && SemisSync.isStale()) return 0;
      return SeMIS.canEdit() ? runAutoRoll() : 0;
    } catch (e) { return 0; }
  }

  /* ── 리마인더 ── */
  const REMINDER_DEFS = [
    { id: "2w", label: "2주일 전", ms: 14 * 86400000 },
    { id: "1w", label: "1주일 전", ms: 7 * 86400000 },
    { id: "1d", label: "1일 전",   ms: 86400000 },
    { id: "1h", label: "1시간 전", ms: 3600000 }
  ];
  const LS_FIRED = "semisl:firedRem";

  function eventStartMsFor(e, dateIso) {
    const d = fromISO(dateIso);
    if (!e.allDay && e.time) {
      const [h, m] = String(e.time).split(":").map(Number);
      d.setHours(h || 0, m || 0, 0, 0);
    } else d.setHours(9, 0, 0, 0); // 종일 일정은 당일 09:00 기준
    return d.getTime();
  }
  const eventStartMs = (e) => eventStartMsFor(e, e.start);

  function firedMap() {
    try { return JSON.parse(localStorage.getItem(LS_FIRED)) || {}; } catch (e) { return {}; }
  }
  function markFired(key) {
    const m = firedMap();
    m[key] = Date.now();
    Object.keys(m).forEach(k => { if (Date.now() - m[k] > 60 * 86400000) delete m[k]; });
    localStorage.setItem(LS_FIRED, JSON.stringify(m));
  }
  function dueReminders(nowMs) {
    nowMs = nowMs || Date.now();
    const fired = firedMap();
    const out = [];
    D().schedules.forEach(e => {
      if (!Array.isArray(e.reminders) || !e.reminders.length) return;
      if (!canSeePriv(e)) return;                            // 타 계정 비공개 일정 제외
      if (!isRepeat(e) && e.done) return;
      const cands = [];
      if (!isRepeat(e)) cands.push(e.start);
      else for (let d = 0; d <= 15; d++) { // 최대 오프셋(2주)을 덮는 창
        const iso = addDays(todayISO(), d);
        if (occursOn(e, iso) === iso) cands.push(iso);
      }
      cands.forEach(occStart => {
        if (occDone(e, occStart)) return;                    // 완료된 회차는 알림 제외
        const startMs = eventStartMsFor(e, occStart);
        e.reminders.forEach(r => {
          const def = REMINDER_DEFS.find(x => x.id === r);
          if (!def) return;
          const key = e.id + "|" + r + (isRepeat(e) ? "|" + occStart : "");
          if (fired[key]) return;
          if (nowMs >= startMs - def.ms && nowMs < startMs)
            out.push({ event: e, offset: r, label: def.label, occStart, key });
        });
      });
    });
    return out;
  }
  let remLast = 0;
  function checkReminders() {
    /* 1분 주기가 몇 분씩 밀렸으면(절전·잠자기 탭에서 깨어남) 이번 회차의 자동 연기는 건너뛴다 —
       동기화가 서버 값을 다시 받은 뒤 다음 회차에 처리 */
    const now = Date.now(), woke = remLast && now - remLast > 150000;
    remLast = now;
    if (!woke) autoRollIfAllowed();                          // 자동 연기/연장(날짜 변경도 자동 반영)
    dueReminders().forEach(d => {
      const when = d.occStart + (d.event.allDay ? " (종일)" : " " + (d.event.time || ""));
      try { toast("⏰ " + d.label + " 알림: " + d.event.title + " — " + when); } catch (e) {}
      try {
        if (typeof Notification !== "undefined" && Notification.permission === "granted")
          new Notification("SeMIS 일정 알림", { body: d.label + " · " + d.event.title + "\n" + when });
      } catch (e) {}
      markFired(d.key);
    });
  }
  let remTimer = null;
  function startReminders() {
    if (remTimer) return;
    try { checkReminders(); } catch (e) {}
    remTimer = setInterval(() => { try { checkReminders(); } catch (e) {} }, 60000);
  }
  function stopReminders() { if (remTimer) { clearInterval(remTimer); remTimer = null; } }

  /* ── 구글캘린더 연동(Google → SeMIS 표시) ── */
  const GCOLOR = { "1": "indigo", "2": "green", "3": "purple", "4": "pink", "5": "yellow",
                   "6": "orange", "7": "sky", "8": "gray", "9": "blue", "10": "teal", "11": "red" };
  let gcalEvents = (() => {
    try { const c = JSON.parse(sessionStorage.getItem("semisl:gcalCache")); return (c && c.items) || []; }
    catch (e) { return []; }
  })();
  let gcalAt = 0, gcalLoading = false;
  const gcalCfg = () => D().gcal || {};

  function mapGcalItem(it) {
    if (!it || !it.start || it.status === "cancelled") return null;
    const allDay = !!it.start.date;
    let start, end, time = "", timeEnd = "";
    if (allDay) {
      start = String(it.start.date).slice(0, 10);
      end = addDays(String((it.end && it.end.date) || it.start.date).slice(0, 10), -1);
      if (end < start) end = start;
    } else {
      const sd = String(it.start.dateTime || "");
      const ed = String((it.end && it.end.dateTime) || sd);
      start = sd.slice(0, 10); end = ed.slice(0, 10) || start;
      time = sd.slice(11, 16); timeEnd = ed.slice(11, 16);
    }
    return { gcalId: it.id, title: it.summary || "(제목 없음)", memo: it.description || "",
             start, end, allDay, time, timeEnd, color: GCOLOR[it.colorId] || "" };
  }

  function fetchGcal(force) {
    const cfg = gcalCfg();
    if (!cfg.enabled || !cfg.apiKey || !cfg.calendarId) return Promise.resolve(false);
    if (typeof fetch === "undefined") return Promise.resolve(false);
    if (!force && (gcalLoading || Date.now() - gcalAt < 5 * 60000)) return Promise.resolve(false);
    gcalLoading = true;
    const tMin = addDays(todayISO(), -400) + "T00:00:00Z";
    const tMax = addDays(todayISO(), 500) + "T00:00:00Z";
    const u = "https://www.googleapis.com/calendar/v3/calendars/" + encodeURIComponent(cfg.calendarId) +
      "/events?key=" + encodeURIComponent(cfg.apiKey) +
      "&singleEvents=true&orderBy=startTime&maxResults=2500" +
      "&timeMin=" + encodeURIComponent(tMin) + "&timeMax=" + encodeURIComponent(tMax);
    return fetch(u)
      .then(r => { if (!r.ok) throw new Error("gcal " + r.status); return r.json(); })
      .then(j => {
        gcalEvents = (j.items || []).map(mapGcalItem).filter(Boolean);
        gcalAt = Date.now(); gcalLoading = false;
        try { sessionStorage.setItem("semisl:gcalCache", JSON.stringify({ at: gcalAt, items: gcalEvents })); } catch (e) {}
        if (String(location.hash).indexOf("schedule") >= 0) SeMIS.renderView();
        return true;
      })
      .catch(() => { gcalLoading = false; return false; });
  }

  /* ── 보기 상태 ── */
  const VIEWS = [
    { id: "day",   label: "일" }, { id: "week",  label: "주" },
    { id: "2week", label: "2주" }, { id: "month", label: "월" },
    { id: "year",  label: "년" }
  ];
  const ui = () => { try { return JSON.parse(localStorage.getItem("semisl:ui")) || {}; } catch (e) { return {}; } };
  const setUi = (patch) => localStorage.setItem("semisl:ui", JSON.stringify(Object.assign(ui(), patch)));

  let view = VIEWS.some(v => v.id === ui().calView) ? ui().calView : "month";
  let anchor = todayISO();
  let fAssignee = ui().calAssignee || "";
  let fHideDone = !!ui().calHideDone;
  let fullscreen = false; // 전체화면(넓게 보기) — 세션 내 임시 상태
  /* 모바일(<768px): 월 달력은 색 점, 고른 날의 일정은 아래 목록. 보기는 '월 · 목록' */
  let mView = ui().calMView === "list" ? "list" : "month";
  let mSel = "";
  let mFrom = "";         // 모바일 목록의 첫 날(날짜 이동 · 검색으로 온 날) — 그 달을 떠나면 쓰지 않는다
  let fq = "", fOpen = false, fAct = -1, fRows = [], fAll = {}, fPool = null, fTimer = 0;   // 일정 검색

  // 전체화면 Esc 해제. 모달이 열려 있으면 모달 닫기가 우선 — 캡처 단계라 app.js 모달 Esc 핸들러보다 먼저 판단
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !fullscreen) return;
    if (dragState) return;                                  // 드래그 취소가 우선
    if (fOpen) return;                                      // 검색 결과 닫기가 우선
    const modal = document.getElementById("modal-overlay");
    if (modal && !modal.classList.contains("hidden")) return; // 모달 우선
    fullscreen = false;
    SeMIS.renderView();
  }, true);

  function setView(v) { if (VIEWS.some(x => x.id === v)) { view = v; setUi({ calView: v }); } }
  function setAnchor(iso) { if (/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) anchor = iso; }
  /* 일정이 보이는 날 — 반복 일정은 오늘부터(진행 중 포함) 다가오는 회차, 끝난 반복이면 마지막 회차 */
  function whereOf(e) {
    const dur = diffDays(e.start, e.end || e.start), t = todayISO();
    const at = (day) => ({ day, end: addDays(day, dur) });
    if (!isRepeat(e)) return at(e.start);
    const until = e.repeat.until || "";
    if (!until || addDays(until, dur + SHIFT_MAX) >= t)
      for (const span of [40, 800]) {
        const nx = occurrenceStarts(e, addDays(t, -dur), addDays(t, span))[0];
        if (nx) return at(nx);
      }
    const last = until && until < t ? addDays(until, SHIFT_MAX) : t;
    const back = occurrenceStarts(e, addDays(last, -400), last);
    return at(back[back.length - 1] || firstShown(e));
  }
  /* 검색 결과로 갈 때 — 그 일정의 날로 달력을 옮기고(모바일 목록도 그 날부터), 거르기에 가려지지 않게 한다 */
  function reveal(e) {
    if (!e || !/^\d{4}-\d{2}-\d{2}$/.test(String(e.start))) return anchor;
    const day = whereOf(e).day;
    showAt(day, { names: namesOf(e), done: occDone(e, day) });
    return day;
  }
  /* 칩이 없는 년 보기는 월 보기로. 돌려주는 값 = 거르기를 풀었는지 */
  function showAt(day, o) {
    anchor = day; mSel = day; mFrom = day;
    if (view === "year") view = "month";
    const offA = !!fAssignee && (o.names || []).indexOf(fAssignee) < 0, offD = fHideDone && !!o.done;
    if (offA || offD) setFilter(offA ? "" : undefined, offD ? false : undefined);
    return offA || offD;
  }
  function setFilter(assignee, hideDone) {
    if (assignee !== undefined && assignee !== null) fAssignee = assignee;
    if (hideDone !== undefined && hideDone !== null) fHideDone = !!hideDone;
    setUi({ calAssignee: fAssignee, calHideDone: fHideDone });
  }

  /* ── 이벤트 질의(반복 회차 전개 포함) ── */
  function filteredEvents() {
    // 반복 일정은 회차별 완료 상태가 다르므로 완료 숨기기는 eventsOnDay 에서 회차 단위로 판정
    // 다른 계정의 "나에게만 보이기" 일정 제외
    return D().schedules.filter(e => canSeePriv(e) &&
      (!fAssignee || hasName(e, fAssignee)) && (!fHideDone || isRepeat(e) || !e.done));
  }
  function evCompare(a, b) {
    if (!!a.done !== !!b.done) return a.done ? 1 : -1;     // 남은 일 위 · 완료 아래(모든 보기 공통)
    const am = (a.allDay || a.end !== a.start) ? 0 : 1;
    const bm = (b.allDay || b.end !== b.start) ? 0 : 1;
    if (am !== bm) return am - bm;
    const at = a.allDay ? "" : (a.time || "");
    const bt = b.allDay ? "" : (b.time || "");
    if (at !== bt) return at < bt ? -1 : 1;
    return String(a.title).localeCompare(String(b.title));
  }
  function gcalOnDay(iso) {
    if (!gcalCfg().enabled || fAssignee) return [];
    const own = new Set(D().schedules.map(e => e.gcalId).filter(Boolean));
    return gcalEvents.filter(e => !own.has(e.gcalId) && e.start <= iso && iso <= (e.end || e.start));
  }
  function eventsOnDay(iso) {
    const native = [];
    filteredEvents().forEach(e => {
      const occ = occursOn(e, iso);
      if (!occ) return;
      if (!isRepeat(e)) { native.push(e); return; }
      const dn = occDone(e, occ);
      if (fHideDone && dn) return;
      const dur = diffDays(e.start, e.end || e.start);
      native.push(Object.assign({}, e, { start: occ, end: addDays(occ, dur), done: dn, occStart: occ }));
    });
    return native.concat(gcalOnDay(iso), inspOnDay(iso)).sort(evCompare);
  }

  /* ── 점검 일정 연동(일정 데이터에 저장 안 함 — 완료 체크는 원본 모듈의 mark 로) ── */
  /* 자체 보안점검(국토부 수검대비)은 선택 실행이라 기한·기록을 일정에 넣지 않는다 */
  const INSP_SRC = [["inspection", () => window.SemisSeclog], ["learn", () => window.SemisLearn], ["tasks", () => window.SemisTasks], ["safe-check", () => window.SemisSafeCheck]];
  let inspCache = {}, inspIdx = {};
  function modCan(module) {
    const mn = SeMIS.menuForModule && SeMIS.menuForModule(module);
    return !!(mn && SeMIS.navVisible && SeMIS.navVisible(mn) && SeMIS.hasModule && SeMIS.hasModule(module));
  }
  function inspBucket(ym) {
    if (inspCache[ym]) return inspCache[ym];
    const from = ym + "-01", to = addDays(addDays(from, 32).slice(0, 8) + "01", -1);
    let items = [];
    INSP_SRC.forEach(([m, api]) => {
      const A = api();
      if (!A || typeof A.calItems !== "function" || !modCan(m)) return;
      try { items = items.concat(A.calItems(from, to) || []); }
      catch (err) { if (typeof console !== "undefined") console.error("[schedule] " + m, err); }
    });
    items.forEach(it => { it.allDay = true; it.time = ""; it.end = it.end || it.start; inspIdx[it.ik] = it; });
    return (inspCache[ym] = items);
  }
  function inspOnDay(iso) {
    if (fAssignee) return [];
    return inspBucket(iso.slice(0, 7)).filter(e => e.start <= iso && iso <= e.end && !(fHideDone && e.done));
  }
  const inspReset = () => { inspCache = {}; inspIdx = {}; fPool = null; };
  const isInsp = (e) => !!(e && e.ik && !e.id);
  const DASH_GO = () => modCan("aud-dash") ? [{ lb: "점검 · 교육 대시보드", ico: "grid", run: () => SeMIS.navigate("aud-dash") }] : [];
  /* 바로 가기 — 점검 일정은 모듈이 준 것, 수검 연동 일정은 수검 상세 · 대시보드 */
  function goOf(e) {
    if (!e) return [];
    if (isInsp(e)) return (e.go || []).filter(g => g && typeof g.run === "function" && (g.ico !== "grid" || modCan("aud-dash")));
    const l = linkOf(e);
    return l && l.go ? l.go(e) : [];
  }
  function goBtns(e, max) {
    return goOf(e).slice(0, max || 2).map((g, i) => `<button type="button" class="chip-go" data-igo="${i}" ${isInsp(e) ? `data-ik="${esc(e.ik)}"` : `data-gev="${esc(e.id)}"`} data-hint="${esc(g.lb)}" aria-label="${esc(g.lb)}">${SeMIS.icon(g.ico || "external", 13)}</button>`).join("");
  }
  function runGo(b) {
    const e = b.dataset.ik ? inspIdx[b.dataset.ik] : D().schedules.find(x => x.id === b.dataset.gev);
    const g = goOf(e)[Number(b.dataset.igo)];
    if (!g) return;
    closeModal();
    g.run();
  }
  /* 점검 일정 완료 = 원본 모듈의 mark(want) — 보안 기록부는 하드카피 집계 '확인'으로 남긴다(일정 데이터에는 저장하지 않음) */
  const inspCan = (e) => !!(e && e.chk && typeof e.mark === "function");
  /* 끌어 옮기기 = 원본 모듈의 move(새 날짜) — 한 날짜 항목만(기간 항목은 move 를 주지 않음) */
  const inspMovable = (e) => !!(e && e.canMove && typeof e.move === "function");
  function inspCheckHTML(e) {
    const c = inspCan(e) ? e.chk : {}, attr = ` data-itoggle="${esc(e.ik)}"`;
    if (e.done) return c.off ? `<span class="chip-check done"${attr} data-hint="완료 — 누르면 해제">✓</span>` : '<span class="chip-check done">✓</span>';
    return c.on ? `<span class="chip-check todo"${attr} data-hint="완료 표시">○</span>` : "";
  }
  function inspToggle(ik) {
    const e = inspIdx[ik];
    if (!inspCan(e)) return;
    const on = !e.done;
    if (!(on ? e.chk.on : e.chk.off) || !e.mark(on)) return;
    const m = e.chkMsg || {};   // 보안 기록부가 아닌 모듈(할 일 등)은 항목이 제 알림 글을 준다
    toast(on ? m.on || "완료 처리했습니다. 보안 기록부에 '확인'으로 남습니다." : m.off || "완료를 해제했습니다.");
    SeMIS.renderView();
  }
  function inspDetail(ik) {
    const e = inspIdx[ik];
    if (!e) return;
    const gs = goOf(e);
    const ed = inspCan(e) && e.chk.edit;
    const parts = ed && Array.isArray(e.chk.parts) ? e.chk.parts : [];
    const st = e.done ? '<span class="badge badge-green">완료</span>' : e.late ? '<span class="badge badge-red">기한 지남</span>' : "";
    const one = parts.length === 1;
    const lock = (p) => p.rec || p.mark === "ng";
    const partHTML = (p) => `<div class="evf-opt${lock(p) ? " is-locked" : ""}"><label class="evf-check"><input type="checkbox" data-ipt="${esc(p.tid)}"${p.rec || p.mark === "ok" || p.mark === "ng" ? " checked" : ""}${lock(p) ? " disabled" : ""}>
        <span class="evf-box" aria-hidden="true">${SeMIS.icon("check", 13)}</span><span>${esc(one ? "완료" : p.name)}</span>${p.rec ? '<small>전산 기록</small>' : p.mark === "ng" ? '<small>이상</small>' : ""}</label></div>`;
    openModal(`
      <h3><span class="cal-dot ev-${esc(pickColor(e.color))}"></span> ${esc(e.title)} ${st}</h3>
      <table class="tbl" style="font-size:.88rem">
        <tr><td style="width:90px;color:var(--text-2)">날짜</td><td>${esc(e.start)} (${esc(dowName(e.start))})</td></tr>
        ${e.sub && (!parts.length || one) ? `<tr><td style="color:var(--text-2)">내용</td><td>${esc(e.sub)}</td></tr>` : ""}
        ${parts.length ? `<tr><td style="color:var(--text-2)">점검 ${SeMIS.ui.tip("체크하면 보안 기록부 하드카피 집계에 '확인'으로 남습니다. 전산 기록 · '이상'은 보안 기록부에서 고칩니다.", "점검 완료 설명")}</td>
          <td><div class="evf-opts evf-opts-col insp-parts">${parts.map(partHTML).join("")}</div></td></tr>` : ""}
      </table>
      <div class="modal-actions${parts.length ? " insp-acts" : ""}"><button type="button" class="btn btn-ghost" id="f-close">${parts.length ? "취소" : "닫기"}</button>${gs.map((g, i) =>
        `<button type="button" class="btn ${i || parts.length ? "btn-ghost" : "btn-primary"}" data-igo="${i}" data-ik="${esc(e.ik)}" title="${esc(g.lb)}">${SeMIS.icon(g.ico || "external", 15)}<span>${esc(g.lb)}</span></button>`).join("")}${
        parts.length ? '<button type="button" class="btn btn-primary" id="f-isave">저장</button>' : ""}</div>`);
    $("#f-close").onclick = closeModal;
    $$("#modal-box [data-igo]").forEach(b => b.onclick = () => runGo(b));
    const sv = $("#f-isave");
    if (sv) sv.onclick = () => {
      const want = {};
      $$("#modal-box [data-ipt]").forEach(i => { if (!i.disabled) want[i.dataset.ipt] = i.checked; });
      const n = e.mark(want);
      closeModal();
      if (n) { toast("저장했습니다."); SeMIS.renderView(); }
    };
  }
  function wireInsp(root) {
    $$("[data-igo]", root).forEach(b => b.onclick = (ev) => { ev.stopPropagation(); runGo(b); });
    $$("[data-itoggle]", root).forEach(b => b.onclick = (ev) => { ev.stopPropagation(); inspToggle(b.dataset.itoggle); });
    $$("[data-ik]", root).forEach(el => {
      if (el.hasAttribute("data-igo")) return;
      el.onclick = (ev) => {
        if (justDragged()) return;                 // 끌어 옮긴 직후의 클릭은 무시
        if (ev.target.closest("[data-igo],[data-itoggle]")) return;
        inspDetail(el.dataset.ik);                 // 키보드는 안의 제목 단추(Enter → click)
      };
    });
  }
  function assigneeList() {
    const used = new Set();
    D().schedules.forEach(e => namesOf(e).forEach(n => used.add(n)));
    const extra = Array.from(used).filter(n => !memberOf(n)).sort();
    return team().map(t => t.name).concat(extra);
  }

  /* ── 데이터 조작 ── */
  /* 연동 일정(insp_* 보안점검, aud_* 수검 기간, audf_* 지적 조치 기한)을 옮기거나 완료 처리하면 원본 모듈에도 되반영한다.
     제목·색은 원본 값이 유지된다. */
  const LINKED = [
    { pre: ["insp_"], api: () => window.SemisInspection, note: "보안점검 연동이 해제됩니다. 점검 기록 자체는 남습니다." },
    { pre: ["aud_", "audf_"], api: () => window.SemisAudit, note: "수검 대응 센터 연동이 해제됩니다. 수검 기록 자체는 남습니다.",
      go: (e) => {
        const A = window.SemisAudit, id = String(e.src || "").indexOf("aud:") === 0 ? String(e.src).slice(4) : "";
        return (A && A.open && id && modCan("audit") ? [{ lb: "수검 상세", ico: "clipboard", run: () => A.open(id) }] : []).concat(DASH_GO());
      } }
  ];
  function linkOf(e) {
    const id = e ? String(e.id) : "";
    return LINKED.find(l => l.pre.some(p => id.indexOf(p) === 0)) || null;
  }
  function backSyncInsp(e) {
    const l = linkOf(e);
    const api = l && l.api();
    if (!api || !api.syncFromSchedule) return false;
    try {
      return api.syncFromSchedule(e.id, { start: e.start, end: e.end || e.start, done: !!e.done });
    } catch (err) { return false; }
  }
  const isInspEvent = (e) => !!linkOf(e);

  /* 요일 기준 반복 — 회차 occ 를 target 날짜로 옮기면 규칙을 target 으로 다시 정한다(마지막 주 규칙은 마지막 주 안이면 유지).
     날짜 차이는 달마다 달라 하루 단위로 밀지 않고, 시작일 · 회차별 완료 표시를 옮긴 달 수만큼 새 규칙의 회차로 옮긴다 */
  function moveNth(e, occ, target) {
    const r = nthRuleOf(target, nthRule(e).nth === -1);
    const md = monthIdx(target) - monthIdx(occ);
    const dur = diffDays(e.start, e.end || e.start);
    const map = (d) => nthAt(monthIdx(d) + md, r);
    const s0 = firstOcc(e);
    e.repeat = Object.assign({}, e.repeat, r);
    e.start = map(s0);
    e.end = addDays(e.start, dur);
    e.doneDates = uniqSort(dList(e, "doneDates").map(map));
    e.undoneDates = uniqSort(dList(e, "undoneDates").map(map));
    if (e.doneFrom) e.doneFrom = map(e.doneFrom);
    if (exOf(e).length) e.repeat.exDates = uniqSort(exOf(e).map(map));
  }

  /* fromOcc = 옮기는 회차(요일 기준 반복만 씀, 없으면 첫 회차) */
  function moveEvent(id, newStart, fromOcc) {
    const e = D().schedules.find(x => x.id === id);
    if (!e || !/^\d{4}-\d{2}-\d{2}$/.test(String(newStart))) return false;
    if (isNthFreq(e)) moveNth(e, /^\d{4}-\d{2}-\d{2}$/.test(String(fromOcc)) ? fromOcc : firstOcc(e), newStart);
    else {
      const dur = diffDays(e.start, e.end || e.start);
      const delta = diffDays(e.start, newStart);
      e.start = newStart;
      e.end = addDays(newStart, dur);
      if (isRepeat(e)) shiftDoneMarks(e, delta);              // 회차별 완료 표시도 함께 이동
    }
    backSyncInsp(e);
    SeMIS.save(); SeMIS.renderView();
    return true;
  }
  /* ── 반복 일정의 회차 하나 · 이후만 다루기(옮기기 · 삭제) ── */
  const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
  function exAdd(e, d) {
    e.repeat = Object.assign({}, e.repeat, { exDates: uniqSort(exOf(e).concat(d)) });
    e.doneDates = dList(e, "doneDates").filter(x => x !== d);
    e.undoneDates = dList(e, "undoneDates").filter(x => x !== d);
  }
  /* e 를 occ 전날(규칙상 날짜 기준)까지로 줄인다 */
  function cutBefore(e, occ) {
    const before = addDays(baseOf(e, occ), -1), u = e.repeat.until || "";
    e.repeat = Object.assign({}, e.repeat, { until: u && u < before ? u : before, exDates: exOf(e).filter(d => d < occ) });
    e.doneDates = dList(e, "doneDates").filter(d => d < occ);
    e.undoneDates = dList(e, "undoneDates").filter(d => d < occ);
  }
  /* occ 부터의 회차를 새 일정으로 떼어 낸다(e 는 그 전까지) */
  function splitFrom(e, occ) {
    const b = baseOf(e, occ), dur = diffDays(e.start, e.end || e.start);
    const c = JSON.parse(JSON.stringify(e));
    c.id = uid("s");
    c.start = b; c.end = addDays(b, dur);
    c.repeat.exDates = exOf(c).filter(d => d >= occ);
    c.doneDates = dList(c, "doneDates").filter(d => d >= occ);
    c.undoneDates = dList(c, "undoneDates").filter(d => d >= occ);
    cutBefore(e, occ);
    D().schedules.push(c);
    return c;
  }
  function removeEvent(e) {
    const lk = linkOf(e), api = lk && lk.api();
    if (api && api.unlinkBySchedule) { try { api.unlinkBySchedule(e.id); } catch (err) { /* 연동 모듈 없음 */ } }
    D().schedules = D().schedules.filter(x => x.id !== e.id);
  }
  /* scope: one = 이 회차만(그 날은 빼고 따로 한 건) · future = 이 회차부터 이후 모두. 돌려줌 = 옮긴 일정 */
  function moveOccurrence(id, occ, target, scope) {
    const e = D().schedules.find(x => x.id === id);
    if (!e || !ISO_RE.test(String(occ)) || !ISO_RE.test(String(target)) || occ === target) return false;
    if (!isRepeat(e) || isInspEvent(e)) return moveEvent(id, addDays(e.start, diffDays(occ, target))) && e;
    const dur = diffDays(e.start, e.end || e.start);
    let moved;
    if (scope === "one") {
      const one = Object.assign(JSON.parse(JSON.stringify(e)), { id: uid("s"), start: target, end: addDays(target, dur),
        repeat: { freq: "none", until: "" }, done: occDone(e, occ), doneFrom: "", doneDates: [], undoneDates: [] });
      exAdd(e, occ);
      D().schedules.push(one);
      moved = one;
    } else {
      const t = moved = occ <= firstShown(e) ? e : splitFrom(e, occ);
      if (isNthFreq(t)) moveNth(t, occ, target);
      else {
        const delta = diffDays(occ, target);
        t.start = addDays(t.start, delta); t.end = addDays(t.start, dur);
        shiftDoneMarks(t, delta);
      }
    }
    SeMIS.save(); SeMIS.renderView();
    return moved;
  }
  /* scope: one = 이 회차만 · future = 이 회차부터 이후 모두 · all = 전체 */
  function deleteOccurrence(id, occ, scope) {
    const e = D().schedules.find(x => x.id === id);
    if (!e) return false;
    const iso = ISO_RE.test(String(occ)) ? occ : firstShown(e);
    if (!isRepeat(e) || scope === "all" || (scope === "future" && iso <= firstShown(e))) removeEvent(e);
    else if (scope === "one") exAdd(e, iso);
    else cutBefore(e, iso);
    SeMIS.save(); SeMIS.renderView();
    return true;
  }
  const mdLabel = (iso) => Number(iso.slice(5, 7)) + "월 " + Number(iso.slice(8)) + "일(" + dowName(iso) + ")";
  function scopeModal(title, lead, opts, onPick) {
    openModal(`
      <h3>${esc(title)}</h3>
      <p class="sc-lead">${lead}</p>
      <div class="scope-picker">${opts.map(o => `<button type="button" class="btn ${o.danger ? "btn-danger" : "btn-ghost"}" data-scope="${o.id}">${esc(o.label)}</button>`).join("")}</div>
      <div class="modal-actions"><button class="btn btn-ghost" id="sc-cancel">취소</button></div>`);
    $("#sc-cancel").onclick = closeModal;
    $$("#modal-box [data-scope]").forEach(b => b.onclick = () => { closeModal(); onPick(b.dataset.scope); });
  }
  function askMoveScope(e, occ, target) {
    scopeModal("반복 일정 옮기기", `<b>${esc(e.title)}</b> — ${esc(mdLabel(occ))} → ${esc(mdLabel(target))}`,
      [{ id: "one", label: "이 회차만" }, { id: "future", label: "이 회차부터 이후 모두" }],
      (sc) => {
        const r = moveOccurrence(e.id, occ, target, sc);
        if (r) toast(sc === "one" ? "이 회차만 옮겼습니다." : "이 회차부터 이후 모두 옮겼습니다 — " + repeatLabel(r) + ".");
      });
  }
  function askDeleteScope(e, occ) {
    scopeModal("반복 일정 삭제", `<b>${esc(e.title)}</b> — ${esc(mdLabel(occ))}`,
      [{ id: "one", label: "이 회차만 삭제" }, { id: "future", label: "이 회차부터 이후 모두 삭제" }, { id: "all", label: "전체 삭제", danger: true }],
      (sc) => { if (deleteOccurrence(e.id, occ, sc)) toast("삭제되었습니다."); });
  }

  function resizeEvent(id, newEnd) {
    const e = D().schedules.find(x => x.id === id);
    if (!e || !/^\d{4}-\d{2}-\d{2}$/.test(String(newEnd))) return false;
    e.end = newEnd < e.start ? e.start : newEnd;
    backSyncInsp(e);
    SeMIS.save(); SeMIS.renderView();
    return true;
  }
  /* 완료 토글 — 반복 일정은 occIso 회차만(scope 기본 one) 처리 */
  function toggleDone(id, occIso, scope) {
    const e = D().schedules.find(x => x.id === id);
    if (!e) return false;
    if (!isRepeat(e)) {
      e.done = !e.done;
      backSyncInsp(e);
    SeMIS.save(); SeMIS.renderView();
      return e.done;
    }
    const iso = /^\d{4}-\d{2}-\d{2}$/.test(String(occIso)) ? occIso : e.start;
    const next = !occDone(e, iso);
    setOccDone(id, iso, DONE_SCOPES.some(s => s.id === scope) ? scope : "one", next);
    return next;
  }

  /* 반복 일정 완료/해제 시 적용 범위를 묻는 모달 */
  function askDoneScope(id, occIso) {
    const e = D().schedules.find(x => x.id === id);
    if (!e) return;
    if (!isRepeat(e)) { toggleDone(id); return; }
    const iso = /^\d{4}-\d{2}-\d{2}$/.test(String(occIso)) ? occIso : e.start;
    const flag = !occDone(e, iso);
    const verb = flag ? "완료" : "완료 해제";
    openModal(`
      <h3>🔁 반복 일정 ${esc(verb)}</h3>
      <p style="font-size:.92rem;color:var(--text-2);margin:0 0 4px">
        <b>${esc(e.title)}</b> — ${esc(iso)} (${esc(dowName(iso))})</p>
      <p style="font-size:.86rem;color:var(--text-3);margin:0 0 12px">
        ${esc(repeatLabel(e))} 반복 일정입니다. ${esc(verb)} 범위를 선택하세요.</p>
      <div class="scope-picker" style="display:flex;flex-direction:column;gap:8px">
        ${DONE_SCOPES.map(s => `<button type="button" class="btn btn-ghost" data-scope="${s.id}"
          style="justify-content:flex-start;text-align:left">${s.label} ${esc(verb)}${
            s.id === "one" ? ` — ${esc(iso)}` :
            s.id === "future" ? ` — ${esc(iso)} 이후` : " — 지난 회차 포함"}</button>`).join("")}
      </div>
      <div class="modal-actions"><button class="btn btn-ghost" id="sc-cancel">취소</button></div>`);
    $("#sc-cancel").onclick = closeModal;
    $$("#modal-box [data-scope]").forEach(b => b.onclick = () => {
      closeModal();
      setOccDone(id, iso, b.dataset.scope, flag);
      const sc = DONE_SCOPES.find(s => s.id === b.dataset.scope);
      toast((sc ? sc.label : "") + " " + verb + " 처리되었습니다.");
    });
  }

  /* ── 일정 드래그 이동 ── */
  /* HTML5 DnD 대신 pointer 이벤트로 직접 구현(고스트 + 드롭 셀 하이라이트). 마우스/펜만 — 터치는 화면 스크롤 보존 */
  let dragState = null;
  let dragEndedAt = 0;                                    // 드래그 직후 click(수정 모달) 억제용
  const justDragged = () => Date.now() - dragEndedAt < 300;

  function cellAtPoint(body, x, y) {
    let list = [];
    try { if (document.elementsFromPoint) list = document.elementsFromPoint(x, y) || []; } catch (e) { list = []; }
    for (let i = 0; i < list.length; i++) {
      const c = list[i] && list[i].closest ? list[i].closest(".cal-cell") : null;
      if (c && body.contains(c)) return c;
    }
    const cells = body.querySelectorAll(".cal-cell");   // 폴백: 좌표-사각형 대조
    for (let i = 0; i < cells.length; i++) {
      const r = cells[i].getBoundingClientRect();
      if (r.width > 0 && x >= r.left && x < r.right && y >= r.top && y < r.bottom) return cells[i];
    }
    return null;
  }

  function dragTeardown() {
    const st = dragState;
    dragState = null;
    if (!st) return null;
    document.removeEventListener("pointermove", onDragMove, true);
    document.removeEventListener("pointerup", onDragUp, true);
    document.removeEventListener("pointercancel", onDragCancel, true);
    document.removeEventListener("keydown", onDragKey, true);
    if (st.ghost && st.ghost.parentNode) st.ghost.parentNode.removeChild(st.ghost);
    if (st.cell) st.cell.classList.remove("drop-hover");
    if (st.el) {
      st.el.classList.remove("dragging");
      try { if (st.el.releasePointerCapture) st.el.releasePointerCapture(st.pid); } catch (e) {}
    }
    if (st.body) st.body.classList.remove("drag-active");
    document.body.classList.remove("cal-dragging");
    return st;
  }

  function onDragMove(ev) {
    const st = dragState;
    if (!st) return;
    if (!st.moved) {
      if (Math.abs(ev.clientX - st.x0) + Math.abs(ev.clientY - st.y0) < 5) return;  // 클릭과 구분
      st.moved = true;
      st.el.classList.add("dragging");
      st.body.classList.add("drag-active");
      document.body.classList.add("cal-dragging");
      const r = st.el.getBoundingClientRect();
      const g = st.el.cloneNode(true);
      ["data-ev", "data-drag", "data-ik", "data-idrag"].forEach(a => g.removeAttribute(a));
      g.className = st.el.className.replace(/\bdragging\b/g, "").trim() + " cal-ghost";
      g.style.cssText = "position:fixed;left:0;top:0;margin:0;z-index:9000;pointer-events:none;" +
        (r.width ? "width:" + Math.min(r.width, 260) + "px;" : "");
      st.ox = (r.left || ev.clientX) - st.x0;
      st.oy = (r.top || ev.clientY) - st.y0;
      st.ghost = g;
      document.body.appendChild(g);
    }
    if (ev.cancelable) ev.preventDefault();
    st.ghost.style.transform = "translate(" + (ev.clientX + st.ox) + "px," + (ev.clientY + st.oy) + "px)";
    const cell = cellAtPoint(st.body, ev.clientX, ev.clientY);
    if (cell !== st.cell) {
      if (st.cell) st.cell.classList.remove("drop-hover");
      st.cell = cell;
      if (cell) cell.classList.add("drop-hover");
    }
  }

  function onDragUp(ev) {
    const st = dragState;
    if (!st) return;
    const moved = st.moved, cell = st.cell, from = st.from, id = st.id, ik = st.ik;
    dragTeardown();
    if (moved) { dragEndedAt = Date.now(); if (ev.stopPropagation) ev.stopPropagation(); }
    if (!moved || !cell) return;
    const day = cell.dataset.day;
    if (!day || day === from) return;
    if (ik) { inspMove(ik, from, day); return; }
    const e = D().schedules.find(x => x.id === id);
    if (!e) return;
    if (isRepeat(e) && !isInspEvent(e)) {
      const occ = occursOn(e, from) || firstShown(e);
      askMoveScope(e, occ, addDays(occ, diffDays(from, day)));
      return;
    }
    if (moveEvent(id, addDays(e.start, diffDays(from, day))))
      toast(isRepeat(e) ? "반복 일정 전체가 이동되었습니다." : "일정이 이동되었습니다.");
  }

  /* 점검 일정 칩 끌기 — 원본 모듈의 날짜를 바꾸고(일정 데이터에는 저장 안 함), 알림의 '되돌리기'로 원래 날짜로 */
  function inspMove(ik, from, day) {
    const e = inspIdx[ik];
    if (!inspMovable(e)) return false;
    const was = e.start, to = addDays(was, diffDays(from, day));
    if (to === was || !e.move(to)) return false;
    toast(e.moveMsg || "날짜를 옮겼습니다.", false, { label: "되돌리기", run: () => { if (e.move(was)) SeMIS.renderView(); } });
    SeMIS.renderView();
    return true;
  }

  function onDragCancel() { dragTeardown(); }
  function onDragKey(ev) {
    if (ev.key !== "Escape" || !dragState) return;
    ev.stopPropagation();
    dragTeardown();
  }

  function wireDragMove(body) {
    $$("[data-drag],[data-idrag]", body).forEach(el => {
      el.addEventListener("pointerdown", (ev) => {
        if (ev.button !== 0) return;
        if (ev.pointerType && ev.pointerType !== "mouse" && ev.pointerType !== "pen") return;
        if (ev.target && ev.target.closest && ev.target.closest("[data-donetoggle],[data-igo],[data-itoggle]")) return;
        if (dragState) dragTeardown();
        dragState = { id: el.dataset.ev, ik: el.dataset.idrag ? el.dataset.ik : "", from: el.dataset.from, el, body, pid: ev.pointerId,
                      x0: ev.clientX, y0: ev.clientY, ox: 0, oy: 0, moved: false, cell: null, ghost: null };
        try { if (el.setPointerCapture) el.setPointerCapture(ev.pointerId); } catch (e) {}
        document.addEventListener("pointermove", onDragMove, true);
        document.addEventListener("pointerup", onDragUp, true);
        document.addEventListener("pointercancel", onDragCancel, true);
        document.addEventListener("keydown", onDragKey, true);
      });
    });
  }

  /* ─────── 제목/이동 ─────── */
  function rangeTitle() {
    const a = fromISO(anchor);
    if (view === "day")   return a.getFullYear() + "년 " + (a.getMonth() + 1) + "월 " + a.getDate() + "일 (" + dowName(anchor) + ")";
    if (view === "month") return a.getFullYear() + "년 " + (a.getMonth() + 1) + "월";
    if (view === "year")  return a.getFullYear() + "년";
    const s = view === "week" ? startOfWeekMon(anchor) : startOfWeek(anchor);
    const e = addDays(s, view === "week" ? 6 : 13);
    const sd = fromISO(s), ed = fromISO(e);
    return sd.getFullYear() + "년 " + (sd.getMonth() + 1) + "월 " + sd.getDate() + "일 ~ " +
      (ed.getFullYear() !== sd.getFullYear() ? ed.getFullYear() + "년 " : "") +
      (ed.getMonth() + 1) + "월 " + ed.getDate() + "일";
  }
  function moveAnchor(dir) {
    const d = fromISO(anchor);
    if (view === "day") d.setDate(d.getDate() + dir);
    else if (view === "week") d.setDate(d.getDate() + dir * 7);
    else if (view === "2week") d.setDate(d.getDate() + dir * 14);
    else if (view === "month") { d.setDate(1); d.setMonth(d.getMonth() + dir); }
    else d.setFullYear(d.getFullYear() + dir);
    anchor = toISO(d);
  }

  /* ── 그리드(주 단위 레인 배치, 구글캘린더식) ── */
  const evIcons = (e) => (e.priv ? "🔒" : "") + (e.vehicle ? "🚗" : "") + (e.room ? "🏢" : "") +
    ((e.reminders || []).length ? "⏰" : "") + (isRepeat(e) ? "🔁" : "") +
    (e.autoDefer ? "⏩" : "") + (e.autoExtend ? "↔️" : "");

  /* 칩 풀이(data-hint — 코어 이름표): 칸에서 잘린 제목 전체 + 시간 · 기간 · 담당 한 줄 */
  function hintOf(e) {
    const multi = (e.end || e.start) !== e.start;
    const meta = [
      !e.allDay && e.time ? e.time + (e.timeEnd ? "~" + e.timeEnd : "") : "",
      multi ? md(e.start) + " – " + md(e.end) : "",
      e.assignee ? String(e.assignee) : "",
      e.sub || "",
      e.done ? "완료" : ""
    ].filter(Boolean).join(" · ");
    return esc(String(e.title || "") + (meta ? "\n" + meta : ""));
  }

  /* 완료 체크: 완료 ✓(항상) / 미완료 ○(호버 시 노출, 클릭으로 완료). 반복 일정은 회차 단위 */
  function checkHTML(e, canWrite, occIso) {
    const occ = occIso || e.start;
    const rep = isRepeat(e);
    const attr = ` data-donetoggle="${esc(e.id)}" data-occ="${esc(occ)}"`;
    if (e.done) return `<span class="chip-check done"${canWrite ? attr + ` data-hint="완료 — 누르면 ${rep ? "범위 선택 후 " : ""}해제"` : ""}>✓</span>`;
    return canWrite ? `<span class="chip-check todo"${attr} data-hint="완료 표시${rep ? " (범위 선택)" : ""}">○</span>` : "";
  }

  /* 점검 일정 칩 — 완료 체크(원본 모듈에 반영) · 눌러 상세 · 아이콘으로 바로 가기.
     끌기는 원본 모듈이 move 를 준 항목만(할 일 — 날짜를 원본에 반영), 점검 · 교육은 끌기 없음 */
  function inspBarHTML(e, style, cls, max, from) {
    const drag = inspMovable(e) ? ` data-idrag="1" data-from="${esc(from || e.start)}"` : "";
    return `<div class="${cls} ev-${esc(pickColor(e.color))} is-insp${e.done ? " done" : ""}${e.late ? " late" : ""}${e.soft ? " soft" : ""}"${style ? ` style="${style}"` : ""}
        data-ik="${esc(e.ik)}"${drag} data-hint="${hintOf(e)}">
      ${inspCheckHTML(e)}
      <button type="button" class="chip-title">${esc(e.title)}</button>${goBtns(e, max || 1)}</div>`;
  }
  function barHTML(it, canWrite, style) {
    const e = it.ev;
    if (isInsp(e)) return inspBarHTML(e, style, "cal-bar" + (it.contL ? " cont-l" : "") + (it.contR ? " cont-r" : ""), 1, it.from);
    if (!e.id && e.gcalId) {
      return `<div class="cal-bar ev-gcal${it.contL ? " cont-l" : ""}${it.contR ? " cont-r" : ""}" style="${style}"
        data-gcal="${esc(e.gcalId)}" data-hint="${hintOf(e)}${esc("\nGoogle 캘린더")}"><span class="chip-g">G</span>
        ${!e.allDay && e.time ? `<span class="chip-time">${esc(e.time)}</span>` : ""}
        <span class="chip-title">${esc(e.title)}</span></div>`;
    }
    return `<div class="cal-bar ev-${esc(e.color || "blue")}${e.done ? " done" : ""}${it.contL ? " cont-l" : ""}${it.contR ? " cont-r" : ""}"
        style="${style}" data-ev="${esc(e.id)}" data-from="${esc(it.from)}" data-occ="${esc(e.start)}" ${canWrite ? 'data-drag="1"' : ""}
        data-hint="${hintOf(e)}">
      ${checkHTML(e, canWrite, e.start)}
      ${!e.allDay && e.time ? `<span class="chip-time">${esc(e.time)}</span>` : ""}
      <span class="chip-title">${evIcons(e)}${esc(e.title)}</span>
      ${e.assignee ? `<span class="chip-tag">${esc(tagsOf(e.assignee))}</span>` : ""}${goBtns(e, 1)}
    </div>`;
  }

  function tchipHTML(it, canWrite, style) {
    const e = it.ev;
    if (isInsp(e)) return inspBarHTML(e, style, "cal-tchip", 1, it.from);
    if (!e.id && e.gcalId) {
      return `<div class="cal-tchip ev-gcal" style="${style}" data-gcal="${esc(e.gcalId)}" data-hint="${hintOf(e)}${esc("\nGoogle 캘린더")}">
        <span class="chip-g">G</span><span class="chip-time">${esc(e.time || "")}</span>
        <span class="chip-title">${esc(e.title)}</span></div>`;
    }
    return `<div class="cal-tchip ev-${esc(e.color || "blue")}${e.done ? " done" : ""}" style="${style}"
        data-ev="${esc(e.id)}" data-from="${esc(it.from)}" data-occ="${esc(e.start)}" ${canWrite ? 'data-drag="1"' : ""}
        data-hint="${hintOf(e)}">
      ${checkHTML(e, canWrite, e.start)}
      <span class="chip-dot"></span>
      <span class="chip-time">${esc(e.time || "")}</span>
      <span class="chip-title">${evIcons(e)}${esc(e.title)}</span>
      ${e.assignee ? `<span class="chip-tag">${esc(tagsOf(e.assignee))}</span>` : ""}
    </div>`;
  }

  /* 한 줄(days = 7칸, 주 보기 3+3+1 배치에서는 3칸 · 1칸)의 칸 · 레인 그리기. dowIn = 요일을 칸 머리에 */
  function weekHTML(days7, monthRef, canWrite, maxLanes, rowCls, dowIn) {
    const today = todayISO();
    const n = days7.length;
    const w0 = days7[0], w6 = days7[n - 1];
    // 주간에 걸치는 occurrence 수집 (일자별 조회 결과를 occurrence 단위로 dedupe)
    const seen = {};
    const items = [];
    days7.forEach(iso => {
      eventsOnDay(iso).forEach(ev => {
        const key = (ev.ik || ev.gcalId || ev.id) + "@" + ev.start;
        if (seen[key]) return;
        seen[key] = true;
        const s = ev.start < w0 ? w0 : ev.start;
        const en = (ev.end || ev.start) > w6 ? w6 : (ev.end || ev.start);
        items.push({
          ev, from: s,
          c1: diffDays(w0, s), c2: diffDays(w0, en),
          bar: ev.allDay || (ev.end || ev.start) !== ev.start,
          contL: ev.start < w0, contR: (ev.end || ev.start) > w6
        });
      });
    });
    // 정렬: 남은 일 → 완료, 그 안에서 바(빠른 시작, 긴 것) → 시간 칩(요일, 시간순)
    items.sort((a, b) => {
      if (!!a.ev.done !== !!b.ev.done) return a.ev.done ? 1 : -1;
      if (a.bar !== b.bar) return a.bar ? -1 : 1;
      if (a.c1 !== b.c1) return a.c1 - b.c1;
      if (a.bar) return ((b.c2 - b.c1) - (a.c2 - a.c1)) || String(a.ev.title).localeCompare(String(b.ev.title));
      return String(a.ev.time || "").localeCompare(String(b.ev.time || "")) || String(a.ev.title).localeCompare(String(b.ev.title));
    });
    // 레인(행) 배정 — 겹치지 않는 가장 낮은 행. 완료 일정은 그 날짜 칸의 남은 일보다 아래 줄에서만
    const lanes = [], openTop = Array(n).fill(-1);
    items.forEach(it => {
      let L0 = 0;
      if (it.ev.done) for (let c = it.c1; c <= it.c2; c++) L0 = Math.max(L0, openTop[c] + 1);
      for (let L = L0; ; L++) {
        if (!lanes[L]) lanes[L] = [];
        if (lanes[L].every(r => it.c2 < r.c1 || it.c1 > r.c2)) { lanes[L].push(it); it.lane = L; break; }
      }
      if (!it.ev.done) for (let c = it.c1; c <= it.c2; c++) openTop[c] = Math.max(openTop[c], it.lane);
    });
    const hidden = Array(n).fill(0);
    items.forEach(it => { if (it.lane >= maxLanes) for (let c = it.c1; c <= it.c2; c++) hidden[c]++; });
    /* 칸 높이 = 날짜(24) + 보이는 줄(줄 20 + 간격 2) + '+n개'(22) — 줄이 칸 밖으로 잘려 안 보이는 일이 없게 */
    const shown = Math.min(maxLanes, items.reduce((n, it) => Math.max(n, it.lane + 1), 0));
    const need = 24 + Math.max(0, shown * 22 - 2) + 22;

    const bg = days7.map((iso, ci) => {
      const d = fromISO(iso);
      const other = monthRef && iso.slice(0, 7) !== monthRef;
      return `<div class="cal-cell${other ? " other" : ""}${iso === today ? " today" : ""}" data-day="${iso}">
        <div class="cal-daynum${d.getDay() === 0 ? " sun" : d.getDay() === 6 ? " sat" : ""}">${d.getDate() === 1 ? (d.getMonth() + 1) + "월 " : ""}${d.getDate()}${dowIn ? `<span class="cal-dow">${DOW[d.getDay()]}</span>` : ""}</div>
        ${hidden[ci] > 0 ? `<button class="cal-more" data-more="${iso}">+${hidden[ci]}개</button>` : ""}
      </div>`;
    }).join("");

    const evHtml = items.filter(it => it.lane < maxLanes).map(it => {
      const style = `grid-column:${it.c1 + 1}/${it.c2 + 2};grid-row:${it.lane + 1}`;
      return it.bar ? barHTML(it, canWrite, style) : tchipHTML(it, canWrite, style);
    }).join("");

    return `<div class="cal-week${rowCls || ""}" style="--wkneed:${need}px${n !== 7 ? ";--wkcols:" + n : ""}"><div class="cal-week-bg">${bg}</div><div class="cal-week-ev">${evHtml}</div></div>`;
  }

  /* 주 보기 — 월화수 / 목금토 / 일. 일요일은 한 줄 전체 폭 · 일정 2줄(넘치면 '+n개') */
  function week3HTML(days7, canWrite) {
    return `<div class="cal-gridwrap view-week w3">` +
      weekHTML(days7.slice(0, 3), null, canWrite, Infinity, " w3-r", true) +
      weekHTML(days7.slice(3, 6), null, canWrite, Infinity, " w3-r", true) +
      weekHTML(days7.slice(6), null, canWrite, 2, " w3-sun", true) + "</div>";
  }

  function gridHTML(days, monthRef, canWrite, maxLanes, viewCls) {
    let html = `<div class="cal-gridwrap ${viewCls}"><div class="cal-grid-head">${DOW.map((d, i) =>
      `<div class="${i === 0 ? "sun" : i === 6 ? "sat" : ""}">${d}</div>`).join("")}</div>`;
    for (let i = 0; i < days.length; i += 7)
      html += weekHTML(days.slice(i, i + 7), monthRef, canWrite, maxLanes);
    return html + "</div>";
  }

  function daysRange(startIso, n) {
    const out = [];
    for (let i = 0; i < n; i++) out.push(addDays(startIso, i));
    return out;
  }

  /* ── 일 보기 ── */
  function chipHTML(e, dayIso, canWrite, compact, noTag) {
    const cont = (e.start < dayIso ? "‹" : "");
    const cont2 = ((e.end || e.start) > dayIso ? "›" : "");
    const timeTxt = (!e.allDay && e.time && e.start === dayIso)
      ? `<span class="chip-time">${esc(e.time)}</span>` : "";
    if (isInsp(e)) return inspBarHTML(e, "", "cal-chip", 2);
    if (!e.id && e.gcalId) {
      return `<div class="cal-chip ev-gcal" data-gcal="${esc(e.gcalId)}" data-hint="${hintOf(e)}${esc("\nGoogle 캘린더")}">
        <span class="chip-g">G</span>${timeTxt}
        <span class="chip-title">${cont}${esc(e.title)}${cont2}</span></div>`;
    }
    return `<div class="cal-chip ev-${esc(e.color || "blue")}${e.done ? " done" : ""}"
        data-ev="${esc(e.id)}" data-from="${esc(dayIso)}" data-occ="${esc(e.start)}" data-hint="${hintOf(e)}">
      ${checkHTML(e, canWrite, e.start)}
      ${timeTxt}
      <span class="chip-title">${cont}${evIcons(e)}${esc(e.title)}${cont2}</span>
      ${!noTag && e.assignee ? `<span class="chip-tag">${esc(tagsOf(e.assignee))}</span>` : ""}${goBtns(e, compact ? 1 : 2)}
    </div>`;
  }

  function dayHTML(canWrite) {
    const sanitize = window.SemisNotice ? SemisNotice.sanitizeHtml : (h) => esc(h);
    const evs = eventsOnDay(anchor);
    const alldays = evs.filter(e => e.allDay);
    const timed = evs.filter(e => !e.allDay);
    const row = (e) => {
      if (isInsp(e)) return `
      <div class="cal-agenda-row">
        <div class="ag-time">종일</div>
        <div class="ag-chip">${chipHTML(e, anchor, false, false, true)}${e.sub ? `<div class="ag-memo">${esc(e.sub)}</div>` : ""}</div>
      </div>`;
      const who = namesHTML(e.assignee);
      return `
      <div class="cal-agenda-row">
        <div class="ag-time">${e.allDay ? "종일" : esc(e.time || "") + (e.timeEnd ? "~" + esc(e.timeEnd) : "")}</div>
        <div class="ag-chip">${chipHTML(e, anchor, canWrite && !!e.id, false, true)}
          ${isRepeat(e) ? `<span class="badge badge-blue">🔁 ${esc(repeatLabel(e))}</span>` : ""}
          ${e.vehicle ? '<span class="badge badge-amber">🚗 차량</span>' : ""}
          ${e.room ? '<span class="badge badge-blue">🏢 회의실</span>' : ""}
          ${who ? `<span class="badge badge-gray">${who}</span>` : ""}
          ${e.memoHtml ? `<div class="ag-memo notice-html">${sanitize(e.memoHtml)}</div>` : (e.memo ? `<div class="ag-memo">${esc(e.memo)}</div>` : "")}</div>
      </div>`;
    };
    return `<div class="cal-dayview" data-day="${esc(anchor)}">
      ${alldays.length ? `<div class="cal-sec-label">종일 / 기간</div>` + alldays.map(row).join("") : ""}
      ${timed.length ? `<div class="cal-sec-label">시간 일정</div>` + timed.map(row).join("") : ""}
      ${!evs.length ? '<div class="empty">이 날짜에 일정이 없습니다.</div>' : ""}
    </div>`;
  }

  /* ── 년 보기 ── */
  function yearHTML() {
    const y = fromISO(anchor).getFullYear();
    const today = todayISO();
    let html = '<div class="cal-year">';
    for (let m = 0; m < 12; m++) {
      const first = y + "-" + p2(m + 1) + "-01";
      const gs = startOfWeek(first);
      html += `<div class="cal-mini"><button class="cal-mini-title" data-gomonth="${first}">${m + 1}월</button>
        <div class="cal-mini-grid">${DOW.map(d => `<span class="mini-dow">${d}</span>`).join("")}`;
      for (let i = 0; i < 42; i++) {
        const iso = addDays(gs, i);
        if (iso.slice(0, 7) !== first.slice(0, 7)) { html += "<span></span>"; continue; }
        const has = eventsOnDay(iso).length > 0;
        html += `<button class="mini-day${iso === today ? " today" : ""}${has ? " has-ev" : ""}" data-goday="${iso}">${fromISO(iso).getDate()}</button>`;
      }
      html += "</div></div>";
    }
    return html + "</div>";
  }

  /* ── 일정 등록/수정 폼 ── */
  function eventForm(id, presetDay, occIso) {
    const e = id ? D().schedules.find(x => x.id === id) : null;
    const start = e ? e.start : (presetDay || todayISO());
    const end = e ? (e.end || e.start) : start;
    const allDay = e ? !!e.allDay : true;
    const rems = e && Array.isArray(e.reminders) ? e.reminders : [];
    const rep = (e && e.repeat) || { freq: "none", until: "" };
    const wasRepeat = !!(e && isRepeat(e));
    const nthR = isNthFreq(e) ? nthRule(e) : nthRuleOf(start);
    const occ = (wasRepeat && /^\d{4}-\d{2}-\d{2}$/.test(String(occIso))) ? occIso : (e ? e.start : start);
    const occWasDone = e ? occDone(e, occ) : false;
    const I = (n) => SeMIS.icon(n, 17);
    const tip = (t, l) => SeMIS.ui.tip(t, l);
    const opt = (id, on, ico, label, help) =>
      `<div class="evf-opt"><label class="evf-check"><input type="checkbox" id="${id}" ${on ? "checked" : ""}>
        <span class="evf-box" aria-hidden="true">${SeMIS.icon("check", 13)}</span>${ico ? I(ico) : ""}<span>${label}</span></label>${help ? tip(help, label + " 설명") : ""}</div>`;
    const selColor = pickColor(e ? e.color : "blue");
    openModal(`
      <div class="evf">
      <div class="evf-body">
        <div class="evf-main">
          <h3 class="evf-title">${e ? "일정 수정" : "일정 등록"}</h3>
          <div class="form-row"><label for="f-title">일정명</label>
            <input id="f-title" value="${esc(e ? e.title : "")}" maxlength="120" placeholder="예: OO회의" autocomplete="off"></div>
          <div class="evf-group">
            <div class="form-grid">
              <div class="form-row"><label for="f-start">시작일</label><input type="date" id="f-start" value="${esc(start)}"></div>
              <div class="form-row"><label for="f-end">종료일</label><input type="date" id="f-end" value="${esc(end)}"></div>
            </div>
            <div class="evf-inline">${opt("f-allday", allDay, "calendar", "종일")}</div>
            <div class="form-grid" id="row-time" ${allDay ? 'style="display:none"' : ""}>
              <div class="form-row"><label for="f-time">시작 시간</label><input type="time" id="f-time" value="${esc(e && e.time ? e.time : "09:00")}"></div>
              <div class="form-row"><label for="f-timeend">종료 시간</label><input type="time" id="f-timeend" value="${esc(e ? e.timeEnd || "" : "")}"></div>
            </div>
            <div class="form-grid">
              <div class="form-row"><label for="f-repeat">반복</label>
                <select id="f-repeat">${REPEAT_DEFS.map(r =>
                  `<option value="${r.id}" ${rep.freq === r.id ? "selected" : ""}>${r.label}</option>`).join("")}</select></div>
              <div class="form-row" id="row-until" ${rep.freq === "none" ? 'style="display:none"' : ""}>
                <label for="f-runtil">반복 종료일</label><input type="date" id="f-runtil" value="${esc(rep.until || "")}"></div>
            </div>
            <div id="row-nth" ${isNthId(rep.freq) ? "" : 'style="display:none"'}>
              <div class="form-grid evf-nthgrid">
                <div class="form-row"><label for="f-nth">몇째 주</label>
                  <select id="f-nth">${NTH_DEFS.map(x => `<option value="${x.id}" ${x.id === nthR.nth ? "selected" : ""}>${x.label}</option>`).join("")}</select></div>
                <div class="form-row"><label for="f-dow">요일</label>
                  <select id="f-dow">${DOW.map((x, i) => `<option value="${i}" ${i === nthR.dow ? "selected" : ""}>${x}요일</option>`).join("")}</select></div>
              </div>
            </div>
            <p class="evf-rnext" id="f-rnext" aria-live="polite"></p>
            <div class="evf-inline" id="row-shift" ${rep.freq === "none" ? 'style="display:none"' : ""}>${opt("f-rshift", !!rep.shift, "", "휴일이면 다음 평일로",
              "공휴일 · 전사 공동 휴일, 담당자의 연차 · 휴가 · 휴무 일정이 있는 날이면 다음 평일로 옮깁니다(반차 제외).")}</div>
          </div>
          <div class="form-row evf-memo"><label>메모</label>
            <div class="nb-toolbar nb-mini">
              <button type="button" data-cmd="bold" title="굵게"><b>B</b></button>
              <button type="button" id="m-link" title="링크">${SeMIS.icon("link", 15)} 링크</button>
              <button type="button" id="m-img" title="이미지">${SeMIS.icon("doc", 15)} 이미지</button>
              <button type="button" id="m-file" title="파일 첨부">${SeMIS.icon("folder", 15)} 파일</button>
            </div>
            <div id="f-memo" class="nb-editor nb-memo" contenteditable="true" data-placeholder="링크·이미지·파일은 붙여넣거나 끌어다 놓아도 됩니다"></div>
            <input type="file" id="m-imgfile" accept="image/*" style="display:none">
            <input type="file" id="m-anyfile" style="display:none" multiple></div>
        </div>
        <aside class="evf-side">
          <section class="evf-sec"><div class="evf-label">색상</div>
            <div class="color-picker" id="f-colors" role="radiogroup" aria-label="색상">${COLORS.map(c =>
              `<button type="button" class="color-swatch ev-${c.id}${selColor === c.id ? " sel" : ""}" data-color="${c.id}" title="${c.label}" aria-label="${c.label}" role="radio" aria-checked="${selColor === c.id}"></button>`).join("")}</div></section>
          <section class="evf-sec"><div class="evf-label">담당자</div>
            <div class="team-picker">${team().map(t => {
              const on = splitNames(e ? e.assignee : "").indexOf(t.name) >= 0;
              return `<button type="button" class="cal-fchip team-btn${on ? " sel" : ""}" data-team="${esc(t.name)}" aria-pressed="${on}">${esc(t.name)}</button>`;
            }).join("")}</div>
            <input id="f-assignee" value="${esc(e ? e.assignee || "" : "")}" maxlength="120" list="assignee-list" placeholder="직접 입력 (쉼표로 구분)" aria-label="담당자 직접 입력">
            <datalist id="assignee-list">${assigneeList().map(a => `<option value="${esc(a)}">`).join("")}</datalist></section>
          <section class="evf-sec"><div class="evf-label">예약</div>
            <div class="evf-opts">${opt("f-vehicle", e && e.vehicle, "car", "차량")}${opt("f-room", e && e.room, "door", "회의실")}</div></section>
          <section class="evf-sec"><div class="evf-label">표시 · 자동 처리</div>
            <div class="evf-opts evf-opts-col">
              ${opt("f-plan", e && e.plan, "grid", "연간계획에 추가", "월간업무일정(연간계획표) 인쇄에 들어갑니다.")}
              ${opt("f-priv", e && e.priv, "lock", "나에게만 보이기", "지금 로그인한 계정에서만 보입니다.")}
              ${opt("f-autodefer", e && e.autoDefer, "forward", "자동 연기", "종료일까지 완료하지 않으면 시작일·종료일이 하루씩 밀립니다. 기간은 그대로입니다.")}
              ${opt("f-autoextend", e && e.autoExtend, "stretch", "자동 연장", "완료하지 않으면 종료일만 하루씩 늘어납니다. 반복 일정에는 쓸 수 없습니다.")}
            </div></section>
          <section class="evf-sec"><div class="evf-label">알림 ${tip("접속 중인 브라우저에 알림이 뜹니다. 종일 일정은 당일 09:00 기준입니다.", "알림 설명")}</div>
            <div class="rem-picker">${REMINDER_DEFS.map(r =>
              `<label class="rem-opt"><input type="checkbox" data-rem="${r.id}" ${rems.includes(r.id) ? "checked" : ""}><span>${r.label}</span></label>`).join("")}</div></section>

        </aside>
      </div>
      <div class="modal-actions evf-foot">
        ${e ? '<button class="btn btn-danger" id="f-del">삭제</button>' : ""}
        <div class="evf-done">
          ${opt("f-done", occWasDone, "", wasRepeat ? `완료 <span class="evf-occ">${esc(occ)} 회차</span>` : "완료")}
          ${wasRepeat ? `<select id="f-donescope" aria-label="완료 적용 범위" style="display:none">${DONE_SCOPES.map(sc =>
            `<option value="${sc.id}">${sc.label}</option>`).join("")}</select>` : ""}
        </div>
        <span class="spacer"></span>
        <button class="btn btn-ghost" id="f-cancel">취소</button>
        <button class="btn btn-primary" id="f-save">저장</button>
      </div>
      </div>`, { wide: true });

    let color = selColor;
    $$("#f-colors .color-swatch").forEach(b => b.onclick = () => {
      color = b.dataset.color;
      $$("#f-colors .color-swatch").forEach(x => {
        x.classList.toggle("sel", x === b);
        x.setAttribute("aria-checked", x === b ? "true" : "false");
      });
    });
    /* 담당자 칩 = 토글(다중 선택). 직접 입력칸과 항상 같은 값을 보게 동기화한다. */
    const syncTeamChips = () => {
      const cur = splitNames($("#f-assignee").value);
      $$(".team-btn").forEach(x => {
        const on = cur.indexOf(x.dataset.team) >= 0;
        x.classList.toggle("sel", on);
        x.setAttribute("aria-pressed", on ? "true" : "false");
      });
    };
    $$(".team-btn").forEach(b => b.onclick = () => {
      const inp = $("#f-assignee");
      const cur = splitNames(inp.value);
      const i = cur.indexOf(b.dataset.team);
      if (i >= 0) cur.splice(i, 1); else cur.push(b.dataset.team);
      inp.value = joinNames(cur);
      syncTeamChips();
    });
    $("#f-assignee").addEventListener("input", syncTeamChips);
    $("#f-allday").onchange = () => {
      $("#row-time").style.display = $("#f-allday").checked ? "none" : "";
    };
    /* 자동 연기/연장은 상호 배타, 반복 일정에는 사용 불가 */
    const defEl = $("#f-autodefer"), extEl = $("#f-autoextend");
    function syncAuto(changed) {
      const rep = $("#f-repeat").value !== "none";
      if (changed === "defer" && defEl.checked) extEl.checked = false;
      if (changed === "extend" && extEl.checked) defEl.checked = false;
      [defEl, extEl].forEach(el => {
        el.disabled = rep;
        if (rep) el.checked = false;
        const box = el.closest(".evf-opt") || el.parentElement;
        box.classList.toggle("is-disabled", rep);
        box.title = rep ? "반복 일정에는 자동 연기·연장을 적용할 수 없습니다." : "";
      });
    }
    defEl.onchange = () => syncAuto("defer");
    extEl.onchange = () => syncAuto("extend");

    /* 요일 기준: 몇째 주 · 요일을 직접 고르기 전에는 시작일을 따라가고, 고른 뒤에는 시작일 = '언제부터'(저장 때 그 뒤 첫 회차로) */
    let nthTouched = isNthFreq(e);
    const nthPick = () => ({ nth: Number($("#f-nth").value), dow: Number($("#f-dow").value) });
    /* 달 단위 반복(매월 · 매분기)은 회차 날짜를 미리 보여 준다 */
    function syncNth() {
      const f = $("#f-repeat").value, nth = isNthId(f);
      $("#row-nth").style.display = nth ? "" : "none";
      $("#row-shift").style.display = f === "none" ? "none" : "";
      const s = $("#f-start").value, until = $("#f-runtil").value;
      if (!MONTH_STEP[f] || !/^\d{4}-\d{2}-\d{2}$/.test(String(s))) { $("#f-rnext").textContent = ""; return; }
      if (nth && !nthTouched) { const r0 = nthRuleOf(s); $("#f-nth").value = String(r0.nth); $("#f-dow").value = String(r0.dow); }
      const tmp = { start: s, end: s, assignee: $("#f-assignee").value,
        repeat: Object.assign({ freq: f, until, shift: $("#f-rshift").checked }, nth ? nthPick() : {}) };
      const all = occurrenceStarts(tmp, s, until || addDays(s, 2000), 4), out = all.slice(0, 3), more = all.length > 3;
      $("#f-rnext").textContent = out.length
        ? "회차 " + out.map((x, i) => (i && x.slice(0, 4) === out[i - 1].slice(0, 4) ? "" : x.slice(0, 4) + ".")
            + Number(x.slice(5, 7)) + "." + Number(x.slice(8)) + "(" + dowName(x) + ")").join(" · ") + (more ? " …" : "")
        : "반복 종료일 전에 회차가 없습니다.";
    }
    ["#f-nth", "#f-dow"].forEach(k => $(k).onchange = () => { nthTouched = true; syncNth(); });
    ["#f-start", "#f-runtil"].forEach(k => { $(k).addEventListener("change", syncNth); $(k).addEventListener("input", syncNth); });
    $("#f-rshift").addEventListener("change", syncNth);

    $("#f-repeat").onchange = () => {
      $("#row-until").style.display = $("#f-repeat").value === "none" ? "none" : "";
      syncNth();
      syncAuto();
      if (wasRepeat) syncDoneScope();
    };
    syncNth();
    syncAuto();

    /* 반복 일정: 완료 체크 상태가 바뀌면 적용 범위 선택을 노출 */
    function syncDoneScope() {
      const row = $("#f-donescope");
      if (!row) return;
      const changed = $("#f-done").checked !== occWasDone;
      row.style.display = (changed && $("#f-repeat").value !== "none") ? "" : "none";
    }
    if (wasRepeat) { $("#f-done").onchange = syncDoneScope; syncDoneScope(); }

    /* 메모 리치 에디터 */
    const med = $("#f-memo");
    med.innerHTML = e ? (e.memoHtml || esc(e.memo || "").replace(/\n/g, "<br>")) : "";
    const rich = window.SemisNotice ? SemisNotice.wireRichMedia(med, "schedules") : null;
    $$(".nb-mini [data-cmd]").forEach(b => {
      b.onmousedown = (ev) => ev.preventDefault();
      b.onclick = () => { med.focus(); try { document.execCommand(b.dataset.cmd); } catch (err) {} };
    });
    $("#m-link").onclick = () => {
      let url = "";
      try { url = window.prompt("링크 주소(URL)를 입력하세요", "https://") || ""; } catch (err) {}
      if (!/^https?:\/\/.+/.test(url)) return;
      med.focus();
      try {
        if (!document.execCommand("createLink", false, url) && rich)
          rich.insert(`<a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a>`);
      } catch (err) { if (rich) rich.insert(`<a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a>`); }
    };
    $("#m-img").onclick = () => $("#m-imgfile").click();
    $("#m-imgfile").onchange = (ev) => { if (rich) rich.addFiles(ev.target.files); ev.target.value = ""; };
    $("#m-file").onclick = () => $("#m-anyfile").click();
    $("#m-anyfile").onchange = (ev) => { if (rich) rich.addFiles(ev.target.files); ev.target.value = ""; };

    $("#f-cancel").onclick = closeModal;
    if (e) $("#f-del").onclick = () => {
      if (isRepeat(e) && !linkOf(e)) { askDeleteScope(e, occ); return; }     // 이 회차만 · 이후 모두 · 전체
      confirmModal("이 일정을 삭제하시겠습니까?"
        + (isRepeat(e) ? " (반복 전체가 삭제됩니다.)" : "")
        + (linkOf(e) ? " (" + linkOf(e).note + ")" : ""), () => {
        removeEvent(e);
        SeMIS.save(); closeModal(); SeMIS.renderView(); toast("삭제되었습니다.");
      });
    };
    $("#f-save").onclick = () => {
      const title = $("#f-title").value.trim();
      let s = $("#f-start").value, en = $("#f-end").value || s;
      if (!title) { toast("일정명을 입력하세요.", true); return; }
      if (!s) { toast("시작일을 입력하세요.", true); return; }
      if (en < s) { const t = s; s = en; en = t; }
      const allday = $("#f-allday").checked;
      const reminders = $$("#modal-box [data-rem]").filter(x => x.checked).map(x => x.dataset.rem);
      const freq = $("#f-repeat").value;
      const runtil = $("#f-runtil").value;
      const repeat = { freq, until: freq === "none" ? "" : runtil };
      if (freq !== "none" && $("#f-rshift").checked) repeat.shift = true;
      let snapped = "";
      if (isNthId(freq)) {                                     // 시작일은 그 뒤 첫 회차로(기간 유지)
        const r = nthPick(), s2 = nthOnOrAfter(s, r);
        if (s2 !== s) { en = addDays(s2, diffDays(s, en)); s = s2; snapped = s2; }
        Object.assign(repeat, r);
      }
      if (freq !== "none" && runtil && runtil < s) {
        toast(snapped ? "반복 종료일이 첫 회차(" + snapped + ")보다 빠릅니다." : "반복 종료일이 시작일보다 빠릅니다.", true); return;
      }
      const sanitize = window.SemisNotice ? SemisNotice.sanitizeHtml : (h) => h;
      const memoHtml = sanitize(med.innerHTML);
      const tmp = document.createElement("div");
      tmp.innerHTML = memoHtml;
      const priv = $("#f-priv").checked;
      const autoDefer  = freq === "none" && $("#f-autodefer").checked;
      const autoExtend = freq === "none" && !autoDefer && $("#f-autoextend").checked;
      const rec = {
        title, memo: (tmp.textContent || "").trim(), memoHtml,
        start: s, end: en, allDay: allday,
        priv, owner: priv ? ((e && e.owner) || meKey()) : "",
        autoDefer, autoExtend,
        time: allday ? "" : ($("#f-time").value || "09:00"),
        timeEnd: allday ? "" : ($("#f-timeend").value || ""),
        color,
        assignee: joinNames(splitNames($("#f-assignee").value)),
        vehicle: $("#f-vehicle").checked,
        room: $("#f-room").checked,
        reminders,
        repeat,
        plan: $("#f-plan").checked
      };
      const wantDone = $("#f-done").checked;
      const scEl = $("#f-donescope");
      const scope = (scEl && DONE_SCOPES.some(x => x.id === scEl.value)) ? scEl.value : "one";
      if (e) {
        const oldR = isNthFreq(e) ? nthRule(e) : null;
        const structChanged = e.start !== s || ((e.repeat && e.repeat.freq) || "none") !== freq
          || !!(oldR && (oldR.nth !== repeat.nth || oldR.dow !== repeat.dow));
        if (!structChanged && freq !== "none" && exOf(e).length) repeat.exDates = exOf(e).slice();   // 뺀 회차는 규칙이 그대로일 때만 남김
        Object.assign(e, rec);
        if (freq === "none") {                                // 반복 해제 → 단일 일정 완료 상태
          e.done = wantDone; clearDoneMarks(e);
        } else if (structChanged) {                           // 시작일/주기 변경 → 회차 기준 재설정
          e.done = false; clearDoneMarks(e);
          if (wantDone) applyOccDone(e, s, scope === "one" ? "all" : scope, true);
        } else if (wantDone !== occWasDone) {
          applyOccDone(e, occ, scope, wantDone);
        }
      } else {
        D().schedules.push(Object.assign({ id: uid("s") }, rec, {
          done: wantDone, doneFrom: "", doneDates: [], undoneDates: []
        }));
      }
      try {
        if (reminders.length && typeof Notification !== "undefined" && Notification.permission === "default")
          Notification.requestPermission();
      } catch (err) {}
      if (e) backSyncInsp(e);
      SeMIS.save(); closeModal(); SeMIS.renderView();
      toast(snapped ? "저장되었습니다. 첫 회차는 " + snapped + "(" + dowName(snapped) + ")입니다." : "저장되었습니다.");
    };
  }

  /* ── 일정 상세(읽기 전용) ── */
  function eventDetail(id, occIso) {
    const e = D().schedules.find(x => x.id === id);
    if (!e) return;
    const sanitize = window.SemisNotice ? SemisNotice.sanitizeHtml : (h) => esc(h);
    const remTxt = (e.reminders || []).map(r => (REMINDER_DEFS.find(d => d.id === r) || {}).label).filter(Boolean).join(", ");
    const occ = (isRepeat(e) && /^\d{4}-\d{2}-\d{2}$/.test(String(occIso))) ? occIso : e.start;
    const dn = occDone(e, occ);
    const dur = diffDays(e.start, e.end || e.start);
    const occEnd = addDays(occ, dur);
    openModal(`
      <h3><span class="cal-dot ev-${esc(pickColor(e.color))}"></span> ${esc(e.title)} ${dn ? '<span class="badge badge-green">완료</span>' : ""}</h3>
      <table class="tbl" style="font-size:.88rem">
        <tr><td style="width:90px;color:var(--text-2)">기간</td><td>${esc(occ)}${occEnd !== occ ? " ~ " + esc(occEnd) : ""}</td></tr>
        <tr><td style="color:var(--text-2)">시간</td><td>${e.allDay ? "종일" : esc(e.time || "") + (e.timeEnd ? " ~ " + esc(e.timeEnd) : "")}</td></tr>
        ${isRepeat(e) ? `<tr><td style="color:var(--text-2)">반복</td><td>${esc(repeatLabel(e))}</td></tr>` : ""}
        ${e.plan || hasShift(e) || e.priv || e.autoDefer || e.autoExtend ? `<tr><td style="color:var(--text-2)">옵션</td><td>${
          e.plan ? '<span class="badge badge-blue">연간계획</span> ' : ""}${
          hasShift(e) ? '<span class="badge badge-gray">휴일이면 다음 평일로</span> ' : ""}${
          e.priv ? '<span class="badge badge-gray">나에게만 보이기</span> ' : ""}${
          e.autoDefer ? '<span class="badge badge-amber">자동 연기 (시작·종료일 이동)</span> ' : ""}${
          e.autoExtend ? '<span class="badge badge-amber">자동 연장 (종료일만 연장)</span>' : ""}</td></tr>` : ""}
        ${e.vehicle || e.room ? `<tr><td style="color:var(--text-2)">예약</td><td>${[e.vehicle ? "차량" : "", e.room ? "회의실" : ""].filter(Boolean).join(" · ")}</td></tr>` : ""}
        ${remTxt ? `<tr><td style="color:var(--text-2)">리마인더</td><td>${esc(remTxt)}</td></tr>` : ""}
        ${e.assignee ? `<tr><td style="color:var(--text-2)">담당자</td><td>${namesHTML(e.assignee, " · ")}</td></tr>` : ""}
        ${e.memoHtml ? `<tr><td style="color:var(--text-2)">메모</td><td class="notice-html">${sanitize(e.memoHtml)}</td></tr>`
          : (e.memo ? `<tr><td style="color:var(--text-2)">메모</td><td style="white-space:pre-wrap">${esc(e.memo)}</td></tr>` : "")}
      </table>
      <div class="modal-actions"><button class="btn btn-ghost" id="f-close">닫기</button></div>`);
    $("#f-close").onclick = closeModal;
  }

  function gcalDetail(gid) {
    const e = gcalEvents.find(x => x.gcalId === gid);
    if (!e) return;
    openModal(`
      <h3><span class="chip-g" style="position:static">G</span> ${esc(e.title)} <span class="badge badge-blue">Google 캘린더</span></h3>
      <table class="tbl" style="font-size:.88rem">
        <tr><td style="width:90px;color:var(--text-2)">기간</td><td>${esc(e.start)}${e.end !== e.start ? " ~ " + esc(e.end) : ""}</td></tr>
        <tr><td style="color:var(--text-2)">시간</td><td>${e.allDay ? "종일" : esc(e.time || "") + (e.timeEnd ? " ~ " + esc(e.timeEnd) : "")}</td></tr>
        ${e.memo ? `<tr><td style="color:var(--text-2)">설명</td><td style="white-space:pre-wrap">${esc(e.memo)}</td></tr>` : ""}
      </table>
      <p class="form-hint" style="margin-top:8px">Google 캘린더에서 관리되는 일정입니다. 수정은 Google 캘린더에서 해주세요.</p>
      <div class="modal-actions"><button class="btn btn-ghost" id="f-close">닫기</button></div>`);
    $("#f-close").onclick = closeModal;
  }

  /* ── 구글 연동 설정 모달 ── */
  function gcalForm() {
    const cfg = gcalCfg();
    openModal(`
      <h3>🔗 구글캘린더 연동</h3>
      <div class="form-row"><label style="display:flex;align-items:center;gap:8px;cursor:pointer">
        <input type="checkbox" id="g-enabled" style="width:auto" ${cfg.enabled ? "checked" : ""}>
        Google → SeMIS 일정 표시 사용</label></div>
      <div class="form-row"><label>구글 캘린더 ID</label>
        <input id="g-calid" value="${esc(cfg.calendarId || "")}" placeholder="예: xxxx@gmail.com (공개 캘린더 ID)"></div>
      <div class="form-row"><label>Google API 키</label>
        <input type="password" id="g-apikey" value="${esc(cfg.apiKey || "")}" placeholder="AIza...">
        <div class="form-hint">발급: console.cloud.google.com → API 및 서비스 → 사용자 인증 정보 → API 키 만들기
        → Google Calendar API 사용 설정. 캘린더가 <b>공개</b> 상태여야 조회됩니다.</div></div>
      <div class="modal-actions">
        <button class="btn btn-ghost" id="g-cancel">취소</button>
        <button class="btn btn-primary" id="g-save">저장</button>
      </div>`);
    $("#g-cancel").onclick = closeModal;
    $("#g-save").onclick = () => {
      D().gcal = {
        enabled: $("#g-enabled").checked,
        calendarId: $("#g-calid").value.trim(),
        apiKey: $("#g-apikey").value.trim()
      };
      SeMIS.save(); closeModal();
      gcalAt = 0;
      fetchGcal(true);
      SeMIS.renderView();
      toast("저장되었습니다.");
    };
  }

  /* ── 모바일 달력 ── */
  function mEvRow(e, dayIso, canWrite) {
    if (isInsp(e)) return `<div class="calm-ev ev-${esc(pickColor(e.color))} is-insp has-go${e.done ? " done" : ""}${e.late ? " late" : ""}" data-ik="${esc(e.ik)}">
      <span class="calm-bar" aria-hidden="true"></span>
      <span class="calm-when">종일</span>
      <button type="button" class="calm-body"><b>${esc(e.title)}</b>${e.sub ? `<small>${esc(e.sub)}</small>` : ""}</button>
      <span class="calm-go">${goBtns(e, 2)}</span>
      ${e.done || (inspCan(e) && e.chk.on) ? `<span class="calm-chk">${inspCheckHTML(e)}</span>` : ""}
    </div>`;
    if (!e.id && e.gcalId) {
      return `<button type="button" class="calm-ev" data-gcal="${esc(e.gcalId)}" style="--evf:#1a73e8">
        <span class="calm-bar" aria-hidden="true"></span>
        <span class="calm-when">${e.allDay || !e.time ? "종일" : esc(e.time)}</span>
        <span class="calm-body"><b>${esc(e.title)}</b><small>Google 캘린더</small></span></button>`;
    }
    const multi = (e.end || e.start) !== e.start;
    const when = !e.allDay && e.time ? esc(e.time) + (e.timeEnd ? `<small>${esc(e.timeEnd)}</small>` : "") : (multi ? "기간" : "종일");
    const sub = [multi ? md(e.start) + " – " + md(e.end) : "", e.assignee ? String(e.assignee) : ""].filter(Boolean).join(" · ");
    return `<div class="calm-ev ev-${esc(pickColor(e.color))}${e.done ? " done" : ""}${goOf(e).length ? " has-go" : ""}" data-ev="${esc(e.id)}" data-from="${esc(dayIso)}" data-occ="${esc(e.start)}">
      <span class="calm-bar" aria-hidden="true"></span>
      <span class="calm-when">${when}</span>
      <button type="button" class="calm-body"><b>${esc(e.title)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</button>
      ${goOf(e).length ? `<span class="calm-go">${goBtns(e, 2)}</span>` : ""}
      ${canWrite ? `<span class="calm-chk">${checkHTML(e, canWrite, e.start)}</span>` : (e.done ? '<span class="calm-chk"><span class="chip-check done">✓</span></span>' : "")}
    </div>`;
  }
  const md = (iso) => { const d = fromISO(iso); return (d.getMonth() + 1) + "." + d.getDate(); };
  const dayLabel = (iso) => { const d = fromISO(iso); return (d.getMonth() + 1) + "월 " + d.getDate() + "일 " + dowName(iso) + "요일"; };
  function mMonthHTML(canWrite) {
    const first = anchor.slice(0, 8) + "01";
    const ym = anchor.slice(0, 7);
    const today = todayISO();
    if (!mSel || mSel.slice(0, 7) !== ym) mSel = today.slice(0, 7) === ym ? today : first;
    const gs = startOfWeek(first);
    const last = addDays(addDays(first, 32).slice(0, 8) + "01", -1);
    const n = diffDays(gs, last) + 1;
    const weeks = Math.ceil(n / 7);
    let cells = "";
    for (let i = 0; i < weeks * 7; i++) {
      const iso = addDays(gs, i);
      const other = iso.slice(0, 7) !== ym;
      const evs = other ? [] : eventsOnDay(iso);
      const open = evs.filter(e => !e.done);
      const dots = (open.length ? open : evs).slice(0, 3).map(e => `<i class="${e.gcalId && !e.id ? "ev-gcal" : "ev-" + esc(pickColor(e.color))}"></i>`).join("");
      const dw = fromISO(iso).getDay();
      cells += `<button type="button" class="calm-day${other ? " other" : ""}${iso === today ? " today" : ""}${iso === mSel ? " sel" : ""}${dw === 0 ? " sun" : dw === 6 ? " sat" : ""}"
        data-mday="${iso}"${other ? ' tabindex="-1" aria-hidden="true"' : ""}>
        <span class="calm-n">${fromISO(iso).getDate()}</span><span class="sr-only">, ${esc(dayLabel(iso))} 일정 ${evs.length}건</span><span class="calm-dots">${dots}${evs.length > 3 ? "<em>+</em>" : ""}</span></button>`;
    }
    const evs = eventsOnDay(mSel);
    return `<div class="calm-grid">${DOW.map((d, i) => `<span class="calm-dow${i === 0 ? " sun" : i === 6 ? " sat" : ""}">${d}</span>`).join("")}${cells}</div>
      <div class="calm-agenda" data-day="${esc(mSel)}">
        <div class="calm-agh"><b>${esc(dayLabel(mSel))}</b>${mSel === today ? '<span class="badge badge-blue">오늘</span>' : ""}<span class="spacer"></span>
          ${canWrite ? `<button type="button" class="calm-add" data-madd="${esc(mSel)}" aria-label="이 날짜에 일정 등록">${SeMIS.icon("plus", 18)}</button>` : ""}</div>
        ${evs.length ? evs.map(e => mEvRow(e, mSel, canWrite)).join("") : '<p class="calm-none">일정 없음</p>'}
      </div>`;
  }
  function mListHTML(canWrite) {
    const today = todayISO();
    const at = mFrom && mFrom.slice(0, 7) === anchor.slice(0, 7) ? mFrom : "";
    const from = at || (anchor.slice(0, 7) === today.slice(0, 7) ? today : anchor.slice(0, 8) + "01");
    let html = "", cnt = 0;
    for (let i = 0; i < 62 && cnt < 80; i++) {
      const iso = addDays(from, i);
      const evs = eventsOnDay(iso);
      if (!evs.length && iso !== at) continue;             // 옮겨 온 날은 일정이 없어도 자리를 보여 준다
      cnt += evs.length;
      html += `<div class="calm-agenda calm-lday" data-day="${iso}"><div class="calm-agh"><b>${esc(dayLabel(iso))}</b>${iso === today ? '<span class="badge badge-blue">오늘</span>' : ""}</div>
        ${evs.map(e => mEvRow(e, iso, canWrite)).join("") || '<p class="calm-none">일정 없음</p>'}</div>`;
    }
    return html || '<p class="calm-none">앞으로 두 달 안에 일정이 없습니다.</p>';
  }
  const mTitle = () => { const a = fromISO(anchor); return a.getFullYear() + "년 " + (a.getMonth() + 1) + "월"; };
  function mobileHTML(canWrite, assignees) {
    return `<div class="calm${mView === "list" ? " is-list" : ""}">
      <div class="calm-top">
        <button type="button" class="icon-btn" id="calm-prev" aria-label="이전 달">${SeMIS.icon("chevl", 20)}</button>
        <b class="calm-title" id="cal-title">${esc(mTitle())}</b>
        <button type="button" class="icon-btn" id="calm-next" aria-label="다음 달">${SeMIS.icon("chevron", 20)}</button>
        <span class="spacer"></span>
        <button type="button" class="calm-today" id="cal-today">오늘</button>
        <div class="seg calm-seg" role="tablist">
          <button type="button" role="tab" class="${mView === "month" ? "on" : ""}" data-mview="month" aria-selected="${mView === "month"}">월</button>
          <button type="button" role="tab" class="${mView === "list" ? "on" : ""}" data-mview="list" aria-selected="${mView === "list"}">목록</button>
        </div>
      </div>
      <div class="calm-find">${findHTML()}${jumpHTML()}</div>
      <div class="calm-filter">
        <button class="cal-fchip${!fAssignee ? " active" : ""}" data-assignee="">전체</button>
        ${assignees.map(x => `<button class="cal-fchip${fAssignee === x ? " active" : ""}" data-assignee="${esc(x)}">${esc(x)}</button>`).join("")}
        <button class="cal-fchip${fHideDone ? " active" : ""}" id="cal-hidedone">완료 숨기기</button>
      </div>
      <div id="cal-body">${mView === "list" ? mListHTML(canWrite) : mMonthHTML(canWrite)}</div>
    </div>`;
  }

  function renderMobile(root, canWrite, assignees) {
    root.innerHTML = `
      <div class="page-head">
        <div class="page-title">안전보안 일정관리</div>
        <span class="spacer"></span>
        ${canWrite ? '<button class="btn btn-primary" id="cal-add">+ 일정 등록</button>' : ""}
        ${planBtn()}
      </div>
      <div class="card cal-card cal-card-m">${mobileHTML(canWrite, assignees)}</div>`;
    const body = $("#cal-body");
    const go = (dir) => { const d = fromISO(anchor); d.setDate(1); d.setMonth(d.getMonth() + dir); anchor = toISO(d); mSel = ""; mFrom = ""; SeMIS.renderView(); };
    $("#calm-prev").onclick = () => go(-1);
    $("#calm-next").onclick = () => go(1);
    $("#cal-today").onclick = () => { anchor = todayISO(); mSel = anchor; mFrom = ""; SeMIS.renderView(); };
    $$("[data-mview]", root).forEach(b => b.onclick = () => { mView = b.dataset.mview; setUi({ calMView: mView }); SeMIS.renderView(); });
    if (canWrite) $("#cal-add").onclick = () => eventForm(null, mView === "month" && mSel ? mSel : todayISO());
    $("#cal-plan").onclick = openPlan;
    $$(".cal-fchip[data-assignee]", root).forEach(b => b.onclick = () => { setFilter(b.dataset.assignee, undefined); SeMIS.renderView(); });
    $("#cal-hidedone").onclick = () => { setFilter(undefined, !fHideDone); SeMIS.renderView(); };
    renderMobileWire(body, canWrite);
    wireFind();
    wireJump();
    fetchGcal(false);
  }
  function renderMobileWire(body, canWrite) {
    $$("[data-mday]", body).forEach(b => b.onclick = () => {
      mSel = b.dataset.mday;
      const dj = $("#cal-jump"); if (dj) dj.value = mSel;
      body.innerHTML = mMonthHTML(canWrite);      // 고른 날만 바꿔 다시 그림(스크롤 위치 유지)
      renderMobileWire(body, canWrite);
    });
    $$("[data-madd]", body).forEach(b => b.onclick = () => eventForm(null, b.dataset.madd));
    $$("[data-donetoggle]", body).forEach(el => el.onclick = (ev) => { ev.stopPropagation(); askDoneScope(el.dataset.donetoggle, el.dataset.occ); });
    const open = (el) => canWrite ? eventForm(el.dataset.ev, null, el.dataset.occ) : eventDetail(el.dataset.ev, el.dataset.occ);
    $$("[data-ev]", body).forEach(el => {
      el.onclick = (ev) => { if (ev.target.closest("[data-donetoggle],[data-igo]")) return; open(el); };
    });
    $$("[data-gcal]", body).forEach(el => el.onclick = () => gcalDetail(el.dataset.gcal));
    wireInsp(body);
  }

  /* ── 일정 검색 · 날짜 이동 ── */
  /* 거르기(담당자 · 완료 숨기기)와 상관없이 이 계정이 볼 수 있는 일정 전체에서 찾고, 고른 결과가 거르기에 가려 있으면 그때 푼다.
     낱말 맞추기(여러 낱말 · 비슷한 말 · 초성)는 통합 검색과 같은 규칙 */
  const FIND_MAX = 20, FIND_SPAN = 365, JUMP_MIN = "2000-01-01", JUMP_MAX = "2099-12-31";
  const attrSel = (k, v) => SeMIS.seekSel(k, v);
  /* 다른 모듈이 준 일정(점검 · 교육 · 할 일)은 앞뒤 1년. 되풀이되는 점검은 다가오는 한 건만 */
  function findPool() {
    if (fPool) return fPool;
    const t = todayISO(), out = [];
    INSP_SRC.forEach(([m, api]) => {
      const A = api();
      if (!A || typeof A.calItems !== "function" || !modCan(m)) return;
      const by = new Map();
      try {
        [].concat(A.calItems(addDays(t, -FIND_SPAN), addDays(t, -1)) || [], A.calItems(t, addDays(t, FIND_SPAN)) || []).forEach(it => {
          const end = it.end || it.start, key = m === "inspection" ? String(it.title).replace(/ \d+\/\d+$/, "") : it.ik;
          const old = by.get(key);
          if (!old || (end >= t ? old.end < t || it.start < old.day : old.end < t && it.start > old.day)) by.set(key, { it, day: it.start, end });
        });
      } catch (err) { if (typeof console !== "undefined") console.error("[schedule] " + m, err); }
      out.push.apply(out, Array.from(by.values()));
    });
    return (fPool = out);
  }
  /* 결과 = 예정(진행 중 포함 · 가까운 순) 다음에 지난 일정(최근 순) */
  function findRows(q) {
    const F = window.SemisSearch, ts = F ? F.terms(q) : [];
    if (!ts.length) return [];
    const t = todayISO(), rows = [];
    const hit = (title, text) => { const r = F.scoreOf({ title, text }, ts); return !!(r && r.full); };
    D().schedules.forEach(e => {
      if (!e || !ISO_RE.test(String(e.start)) || !canSeePriv(e)) return;
      const res = [e.room ? "회의실" : "", e.vehicle ? "차량" : ""].filter(Boolean).join(" · ");
      if (!hit(e.title, [e.title, e.memo, e.assignee, res])) return;
      const w = whereOf(e);
      rows.push({ title: e.title || "", day: w.day, end: w.end, time: e.allDay ? "" : e.time || "", done: occDone(e, w.day), color: pickColor(e.color),
        meta: [isRepeat(e) ? repeatLabel(e) : "", e.assignee, res], memo: e.memo || "", names: namesOf(e), sel: attrSel("data-ev", e.id) + attrSel("data-occ", w.day) });
    });
    findPool().forEach(({ it, day, end }) => {
      if (hit(it.title, [it.title, it.sub])) rows.push({ title: it.title, day, end, time: "", done: !!it.done, color: pickColor(it.color),
        meta: [], memo: it.sub || "", names: [], sel: attrSel("data-ik", it.ik) });
    });
    if (gcalCfg().enabled) {
      const own = new Set(D().schedules.map(e => e.gcalId).filter(Boolean));
      gcalEvents.forEach(e => {
        if (!own.has(e.gcalId) && hit(e.title, [e.title, e.memo])) rows.push({ title: e.title || "", day: e.start, end: e.end || e.start, time: e.allDay ? "" : e.time || "",
          done: false, color: "gcal", meta: ["Google 캘린더"], memo: e.memo || "", names: [], sel: attrSel("data-gcal", e.gcalId) });
      });
    }
    rows.forEach(r => { r.past = r.end < t; });
    const key = (r) => r.day + (r.time || "00:00");
    return rows.sort((a, b) => a.past !== b.past ? (a.past ? 1 : -1)
      : (a.past ? key(b).localeCompare(key(a)) : key(a).localeCompare(key(b))) || a.title.localeCompare(b.title));
  }
  const findHTML = () => `<div class="cal-find no-print" id="cal-find">${SeMIS.ui.search("cal-q", "제목 · 내용 · 담당자 검색", fq)}
      <p class="sr-only" id="calf-live" aria-live="polite"></p><div class="calf-pop" id="calf-pop" role="listbox" aria-label="일정 검색 결과" hidden></div></div>`;
  const jumpHTML = () => `<label class="cal-jump no-print"><span>날짜 이동</span><input type="date" id="cal-jump" min="${JUMP_MIN}" max="${JUMP_MAX}" value="${esc(anchor)}"></label>`;

  function findRowHTML(r, i, ts) {
    const F = window.SemisSearch, y = Number(r.day.slice(0, 4)), inMemo = r.memo && F.scoreOf({ title: "", text: r.memo }, ts);
    const sub = [r.end !== r.day ? md(r.day) + " – " + md(r.end) : "", r.time].concat(r.meta).filter(Boolean).join(" · ");
    return `<button type="button" class="calf-it${r.done ? " done" : ""}" role="option" id="calf-o${i}" data-fi="${i}" tabindex="-1" aria-selected="false">
      <span class="calf-d"><b>${Number(r.day.slice(5, 7))}월 ${Number(r.day.slice(8))}일</b><small>${y !== Number(todayISO().slice(0, 4)) ? y + "년 " : ""}${dowName(r.day)}요일</small></span>
      <span class="calf-bar ev-${esc(r.color)}" aria-hidden="true"></span>
      <span class="calf-tx"><b>${F.hl(r.title, ts)}</b>${sub ? `<small>${F.hl(sub, ts)}</small>` : ""}${inMemo ? `<small class="calf-m">${F.hl(F.snip(r.memo, ts, 70), ts)}</small>` : ""}</span>
      ${r.done ? '<span class="badge badge-green">완료</span>' : ""}</button>`;
  }
  function paintFind() {
    const pop = $("#calf-pop"), inp = $("#cal-q");
    if (!pop || !inp) return;
    /* 치는 중인 끝 자모는 빼고 찾는다(초성만 친 검색은 그대로) */
    const v = /^[ㄱ-ㅎ\s]+$/.test(fq) ? fq.trim() : SeMIS.ui.searchValue(fq);
    const ts = window.SemisSearch ? SemisSearch.terms(v) : [];
    const on = fOpen && ts.length > 0;
    pop.hidden = !on;
    inp.setAttribute("aria-expanded", String(on));
    inp.removeAttribute("aria-activedescendant");
    fAct = -1;
    if (!on) { fRows = []; pop.innerHTML = ""; $("#calf-live").textContent = ""; return; }
    const all = findRows(v);
    fRows = [];
    let html = "";
    [["예정", all.filter(r => !r.past)], ["지난 일정", all.filter(r => r.past)]].forEach(([name, list]) => {
      if (!list.length) return;
      const show = fAll[name] ? list : list.slice(0, FIND_MAX);
      html += `<div class="calf-g" role="presentation">${name}<small>${list.length}</small></div>` + show.map(r => findRowHTML(r, fRows.push(r) - 1, ts)).join("");
      if (show.length < list.length) html += `<button type="button" class="calf-more" data-fmore="${name}" tabindex="-1">${list.length - show.length}건 더 보기</button>`;
    });
    pop.innerHTML = html || '<p class="calf-none">맞는 일정이 없습니다.</p>';
    $("#calf-live").textContent = all.length ? "일정 " + all.length + "건" : "맞는 일정 없음";
    $$("[data-fi]", pop).forEach(b => b.onclick = () => pickFound(fRows[Number(b.dataset.fi)]));
    $$("[data-fmore]", pop).forEach(b => b.onclick = () => { const y = pop.scrollTop; fAll[b.dataset.fmore] = true; paintFind(); pop.scrollTop = y; inp.focus(); });
  }
  const stopFind = () => { clearTimeout(fTimer); fTimer = 0; fOpen = false; fAll = {}; };
  function closeFind() { const was = fOpen; stopFind(); if (was) paintFind(); }
  /* 결과로 이동 — 보기는 그대로 두고 그 날로 옮겨 칩을 강조한다. 칸이 모자라 '+n개'에 가린 일정은 그날 일 보기로 */
  function pickFound(r, byKey) {
    if (!r) return;
    stopFind();
    const mob = !!(SeMIS.isMobile && SeMIS.isMobile());
    const eased = showAt(r.day, r);
    const draw = () => { SeMIS.seek({ route: "schedule", sel: r.sel }); SeMIS.renderView(); };
    draw();
    if (!mob && view !== "day" && !$("#cal-body " + r.sel)) { view = "day"; draw(); }
    if (eased) toast("담당자 · 완료 숨기기 조건을 풀고 표시했습니다.");
    const inp = byKey && $("#cal-q");
    if (inp) inp.focus({ preventScroll: true });
  }
  function wireFind() {
    const inp = $("#cal-q"), pop = $("#calf-pop");
    if (!inp || !pop) return;
    const run = () => { stopFind(); fOpen = true; paintFind(); };
    const move = (n) => {
      const els = $$("[data-fi]", pop);
      if (!els.length) return;
      fAct = (n + els.length) % els.length;
      els.forEach((el, i) => { el.classList.toggle("active", i === fAct); el.setAttribute("aria-selected", String(i === fAct)); });
      inp.setAttribute("aria-activedescendant", els[fAct].id);
      if (els[fAct].scrollIntoView) els[fAct].scrollIntoView({ block: "nearest" });
    };
    ["role:combobox", "aria-autocomplete:list", "aria-controls:calf-pop", "aria-expanded:false"].forEach(x => { const [k, v] = x.split(":"); inp.setAttribute(k, v); });
    inp.oninput = () => { fq = inp.value; clearTimeout(fTimer); fTimer = setTimeout(run, 120); };
    inp.onclick = () => { if (!fOpen && fq) run(); };
    inp.onkeydown = (ev) => {
      if (ev.isComposing || ev.keyCode === 229) return;    // 한글 조합 중의 Enter · 화살표는 글자 확정
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault();
        if (!fOpen) run();
        move(ev.key === "ArrowDown" ? fAct + 1 : fAct < 0 ? -1 : fAct - 1);
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        if (!fOpen || fTimer) run();                        // 막 친 글자까지 찾은 뒤에 고른다
        pickFound(fRows[Math.max(0, fAct)], true);
      } else if (ev.key === "Escape" && fOpen) { ev.preventDefault(); ev.stopPropagation(); closeFind(); }
    };
    $("#cal-find").addEventListener("focusout", (ev) => { if (ev.relatedTarget && !ev.relatedTarget.closest("#cal-find")) closeFind(); });
    /* 검색하는 동안 동기화 등으로 화면이 다시 그려지면 이어서 칠 수 있게 */
    if (fOpen) { paintFind(); inp.focus({ preventScroll: true }); inp.setSelectionRange(fq.length, fq.length); }
  }
  document.addEventListener("pointerdown", (ev) => { if (fOpen && !(ev.target.closest && ev.target.closest("#cal-find"))) closeFind(); }, true);

  /* 지금 보기 그대로 그 날로 — 본문만 다시 그려 날짜칸(치는 중 · 휴대폰 날짜판)이 닫히지 않는다 */
  function jumpTo(iso) {
    if (!ISO_RE.test(String(iso)) || iso < JUMP_MIN || iso > JUMP_MAX) return false;
    anchor = iso; mSel = iso; mFrom = iso;
    if (SeMIS.seekStop) SeMIS.seekStop();                  // 방금 검색으로 온 칩을 따라가던 강조 · 스크롤은 그만
    const body = $("#cal-body"), ttl = $("#cal-title"), canWrite = SeMIS.canEdit();
    if (!body || !ttl) { SeMIS.renderView(); return true; }
    if (SeMIS.isMobile && SeMIS.isMobile()) {
      ttl.textContent = mTitle();
      body.innerHTML = mView === "list" ? mListHTML(canWrite) : mMonthHTML(canWrite);
      renderMobileWire(body, canWrite);
      return true;
    }
    ttl.textContent = rangeTitle();
    paintGrid(canWrite);
    const el = $('.cal-cell[data-day="' + iso + '"], [data-goday="' + iso + '"]', body);
    if (el) {
      SeMIS.flashEl(el, 2000, false);
      if (el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
    }
    return true;
  }
  function wireJump() {
    const inp = $("#cal-jump");
    if (inp) inp.onchange = () => { jumpTo(inp.value); };
  }

  /* ── 월간업무일정(연간계획표) — '연간계획에 추가' 일정을 달 칸에 모아 A4 가로 한 장 ── */
  /* 흑백 인쇄에서도 갈리게 — 바탕 밝기 4단(L* 95 · 90 · 84 · 78) × 왼쪽 띠 모양(실선 · 긴 점선 · 점선 · 겹선), 글자 대비 8:1 이상.
     [바탕, 띠 색, 띠 모양] — 자주 쓰는 빨강(점검) · 청록 · 초록 · 파랑 · 하늘 · 갈색은 밝기나 띠 모양이 서로 다르다 */
  const PLAN_STYLE = {
    red: ["#fbc5b9", "#ab3425", "solid"], orange: ["#f3c9ae", "#964902", "dashed"], yellow: ["#f9f0da", "#6c5e01", "solid"],
    green: ["#cdeace", "#036e29", "dotted"], teal: ["#d6f8f3", "#0b6a63", "dashed"], sky: ["#c1e8ff", "#286580", "solid"],
    blue: ["#c1bde5", "#4954b7", "double"], purple: ["#e5c8ed", "#8541a0", "dotted"], pink: ["#fed9e0", "#b32058", "double"],
    rose: ["#ffecf1", "#79545e", "dotted"], brown: ["#e2b99e", "#825433", "dashed"], gray: ["#bac2cb", "#585f67", "solid"]
  };
  const planStyle = (e) => PLAN_STYLE[pickColor(e.color)] || PLAN_STYLE.blue;
  const planVars = (e) => { const [bg, bd, bs] = planStyle(e); return `--pl-bg:${bg};--pl-bd:${bd};--pl-bs:${bs};--pl-bw:${bs === "double" ? 4 : 3}px`; };
  const PLAN_PART = /\s*\((계속|종료|시작)\)\s*$/;                     // '위험성평가(계속)'은 '위험성평가'와 한 줄
  const planRank = (e) => {
    const f = freqOf(e);
    return f === "daily" ? 0 : f === "weekly" || f === "2week" ? 1 : f === "monthly" || f === "monthlyNth" ? 2
      : f === "quarterly" || f === "quarterlyNth" ? 3 : f === "yearly" ? 4 : 5;
  };
  const planItems = (y) => (D().schedules || []).filter(e => e && e.plan && canSeePriv(e)).map((e, i) => {
    const ds = occurrenceStarts(e, y + "-01-01", y + "-12-31");
    if (!ds.length) return null;
    const m = {};
    ds.forEach(d => { const k = Number(d.slice(5, 7)); (m[k] = m[k] || []).push(d); });
    return { e, m, i, ks: Object.keys(m).map(Number), key: String(e.title || "").replace(PLAN_PART, "").trim() };
  }).filter(Boolean);
  /* 줄 = 같은 이름 묶음, 달이 겹치지 않는 묶음끼리는 한 줄에 함께(엑셀 연간계획표처럼). 자주 하는 일이 위 */
  function planData(y) {
    const units = [];
    planItems(y).forEach(it => {
      const u = units.find(x => x.key === it.key && it.ks.every(k => !x.c[k]));
      if (u) { it.ks.forEach(k => { u.c[k] = it; }); u.n += it.ks.length; u.rank = Math.min(u.rank, planRank(it.e)); }
      else {
        const c = {};
        it.ks.forEach(k => { c[k] = it; });
        units.push({ key: it.key, c, n: it.ks.length, rank: planRank(it.e), first: Math.min(...it.ks), i: it.i });
      }
    });
    units.sort((a, b) => b.n - a.n || a.first - b.first || a.rank - b.rank || a.i - b.i);    // 같으면 등록 순서
    const rows = [];
    units.forEach(u => {
      const ks = Object.keys(u.c);
      const r = rows.find(row => ks.every(k => !row[k]));
      if (r) ks.forEach(k => { r[k] = u.c[k]; });
      else { const row = {}; ks.forEach(k => { row[k] = u.c[k]; }); rows.push(row); }
    });
    return { y: Number(y), rows, count: units.reduce((n, u) => n + new Set(Object.values(u.c)).size, 0) };
  }
  /* 달 칸 하나 — 아랫줄(한 달에 여러 번이면 주기, 한 번이면 날짜) · 완료(그 달 회차 모두면 사선) · 누르면 열 회차(남은 첫 회차) */
  function planCell(it, k) {
    const e = it.e, ds = it.m[k], f = freqOf(e);
    const done = ds.filter(d => occDone(e, d)).length, all = done === ds.length;
    let sub = ds.length > 1
      ? (f === "daily" ? "매일" : f === "weekly" || f === "2week" ? (f === "weekly" ? "매주 " : "2주마다 ") + DOW[fromISO(e.start).getDay()] : ds.length + "회")
      : Number(ds[0].slice(8)) + "일(" + dowName(ds[0]) + ")";
    if (all) sub += " · 완료"; else if (done) sub += " · " + done + "/" + ds.length + " 완료";
    return { e, title: String(e.title || ""), sub, all, occ: ds.find(d => !occDone(e, d)) || ds[0] };
  }
  const CI_SVG = `<svg viewBox="0 0 200 40" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="AIRZETA">
      <g transform="translate(-4 -5.5) scale(.5)"><polygon points="84.6,15.1 61.3,15.1 10.9,55.1 37.2,55.1 37.2,38.9 65,38.9" fill="#df4552"/><polygon points="86.1,41.8 67.3,41.8 67.3,63.2 39.5,63.2 12.6,87.9 52.4,87.9" fill="#1b3088"/></g>
      <text x="46" y="31" textLength="150" lengthAdjust="spacingAndGlyphs" font-family="'Arial Black', Arial, Helvetica, sans-serif" font-size="30" font-weight="900" font-style="italic" fill="#1b3088">AIRZETA</text></svg>`;
  /* 인쇄 높이 어림 — 칸 폭(≈20mm)에 한글 1em · 그 밖 0.58em 으로 낱말 단위 줄바꿈을 셈 */
  function planLines(text, fs) {
    const cap = 20 / (fs * 0.3528), w = (t) => Array.from(t).reduce((n, ch) => n + (/[\u3131-\uD7A3\u4E00-\u9FFF]/.test(ch) ? 1.02 : 0.6), 0);
    let lines = 1, cur = 0;
    String(text).split(/\s+/).filter(Boolean).forEach(wd => {
      const ww = w(wd), add = cur ? ww + 0.3 : ww;
      if (cur && cur + add > cap) { lines++; cur = ww; } else cur += add;
      while (cur > cap) { lines++; cur -= cap; }
    });
    return lines;
  }
  function planHTML(y) {
    const P = planData(y), R = P.rows.length;
    const fs = R > 24 ? 6.2 : R > 18 ? 6.8 : R > 14 ? 7.4 : 8.2, minH = R > 18 ? 8 : 10;
    const lh = fs * 1.25 * 0.3528;
    const tall = P.rows.reduce((t, r) => t + Math.max(minH, 2.4 + lh * 0.84 + lh * Math.max(1, ...Object.values(r).map(it => planLines(it.e.title, fs)))), 0);
    const zoom = Math.min(1, Math.floor(166 / Math.max(1, tall) * 100) / 100);    // 쪽 높이 192mm − 제목 · 머리 · 꼬리 26mm
    const d = new Date(), st = d.getFullYear() + "." + p2(d.getMonth() + 1) + "." + p2(d.getDate());
    const cell = (it, k) => {
      if (!it) return "<td></td>";
      const c = planCell(it, k), [bg, bd, bs] = planStyle(it.e);
      return `<td class="${c.all ? "dn" : ""}" style="background-color:${bg};border-left:${bs === "double" ? 4 : 3}px ${bs} ${bd}"><b>${esc(c.title)}</b><small>${esc(c.sub)}</small></td>`;
    };
    const css = `@page{size:A4 landscape;margin:9mm 10mm}*{box-sizing:border-box}
body{margin:0;font-family:"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif;color:#1d2a2f;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.h{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2.5px solid #1d2a2f;padding-bottom:5px;margin-bottom:7px}
h1{font-size:15pt;margin:0;letter-spacing:-.01em}.lg svg{display:block;height:6.2mm;width:auto;opacity:.82}
table{width:100%;border-collapse:collapse;table-layout:fixed}th{background:#1d2a2f;color:#fff;font-size:9.5pt;padding:4px 2px;border:1px solid #1d2a2f}
td{border:1px solid #c3cecc;padding:3px 4px;vertical-align:middle;text-align:center;font-size:${fs}pt;line-height:1.25;word-break:keep-all;overflow-wrap:anywhere;height:${R > 18 ? 8 : 10}mm}
td b{display:block;font-weight:600}td small{display:block;font-size:.84em;color:#56656b;margin-top:1px}
td.dn{background-image:linear-gradient(to top right,transparent calc(50% - .45px),#1d2a2f calc(50% - .45px),#1d2a2f calc(50% + .45px),transparent calc(50% + .45px))}
td.dn b,td.dn small{color:#56656b}
tr{break-inside:avoid}.none{padding:30px 0;text-align:center;color:#56656b}
.f{display:flex;justify-content:space-between;margin-top:5px;font-size:7.4pt;color:#56656b}
.f svg{width:5mm;height:3.2mm;vertical-align:-.6mm;margin-right:4px}
.z{zoom:${zoom}}`;
    const months = Array.from({ length: 12 }, (_, i) => i + 1);
    return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(y)}년 월간업무일정</title><style>${css}</style></head><body>
      <div class="h"><h1>ICNKF ${esc(y)}년 월간 안전 · 보안 업무 일정</h1><div class="lg">${CI_SVG}</div></div>
      ${R ? `<div class="z"><table><thead><tr>${months.map(m => `<th>${m}월</th>`).join("")}</tr></thead>
        <tbody>${P.rows.map(r => `<tr>${months.map(m => cell(r[m], m)).join("")}</tr>`).join("")}</tbody></table></div>`
        : '<p class="none">이 해에 연간계획에 추가한 일정이 없습니다.</p>'}
      <div class="f"><span><svg viewBox="0 0 20 13" aria-hidden="true"><rect x=".5" y=".5" width="19" height="12" fill="#fff" stroke="#8a979c"/><line x1=".5" y1="12.5" x2="19.5" y2=".5" stroke="#1d2a2f" stroke-width="1"/></svg>사선 = 완료</span><span>출력 ${esc(st)}</span></div></body></html>`;
  }
  function printPlanDoc(html) {
    try {
      const fr = document.createElement("iframe");
      fr.style.cssText = "position:fixed;right:0;bottom:0;width:2px;height:2px;border:0;visibility:hidden";
      document.body.appendChild(fr);
      const doc = fr.contentWindow.document;
      doc.open(); doc.write(html); doc.close();
      const fire = () => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (err) { /* 인쇄 대화상자를 못 여는 브라우저 */ } };
      if (doc.readyState === "complete") setTimeout(fire, 300); else fr.onload = () => setTimeout(fire, 300);
      setTimeout(() => { try { fr.remove(); } catch (err) { /* 이미 닫힘 */ } }, 60000);
    } catch (err) { toast("인쇄 대화상자를 열 수 없습니다.", true); }
  }
  /* 월간업무일정 화면 — 일정관리 안의 다른 보기(주소는 그대로, 다른 화면으로 옮기면 달력으로). planYear 0 = 달력 */
  let planYear = 0;
  if (typeof window !== "undefined") window.addEventListener("hashchange", () => { planYear = 0; fq = ""; closeFind(); });
  function openPlan() {
    const ay = Number(anchor.slice(0, 4));
    planYear = [ay, ay + 1, ay + 2].find(y => planItems(y).length) || ay;
    SeMIS.renderView();
  }
  /* 칸을 누르면 달력의 그 회차로 옮겨 강조하고 수정 창(권한 없으면 상세)을 연다 */
  function focusOcc(id, occ) {
    const e = D().schedules.find(x => x.id === id);
    if (!e || !ISO_RE.test(String(occ))) return;
    planYear = 0; anchor = occ; mSel = occ;
    const q = (k, v) => "[" + k + '="' + String(v).replace(/["\\]/g, "") + '"]';
    if (SeMIS.seek) SeMIS.seek({ route: "schedule", sel: [q("data-ev", id) + q("data-from", occ), q("data-ev", id) + q("data-occ", occ), q("data-more", occ), q("data-ev", id)] });
    SeMIS.renderView();
    setTimeout(() => { SeMIS.canEdit() ? eventForm(id, null, occ) : eventDetail(id, occ); }, 450);
  }
  function planItemHTML(c) {
    return `<button type="button" class="pl-it${c.all ? " dn" : ""}" style="${planVars(c.e)}" data-pl-ev="${esc(c.e.id)}" data-pl-occ="${esc(c.occ)}"
      data-hint="${esc(c.title + " — " + c.sub)}"><b>${esc(c.title)}</b><small>${esc(c.sub)}</small></button>`;
  }
  function renderPlan(root) {
    const y = planYear, P = planData(y), mob = !!(SeMIS.isMobile && SeMIS.isMobile());
    const months = Array.from({ length: 12 }, (_, i) => i + 1);
    let body;
    if (!P.rows.length) body = `<p class="pl-none">${y}년에 연간계획에 추가한 일정이 없습니다.</p>`;
    else if (mob) body = `<div class="pl-ml">${months.map(m => {
        const cs = P.rows.map(r => r[m]).filter(Boolean).map(it => planCell(it, m));
        return `<section class="pl-mo"><h3>${m}월</h3>${cs.length ? cs.map(planItemHTML).join("") : '<p class="pl-none">없음</p>'}</section>`;
      }).join("")}</div>`;
    else body = `<div class="pl-scroll"><table class="pl-table tbl-keep" data-no-stack><thead><tr>${months.map(m => `<th>${m}월</th>`).join("")}</tr></thead>
        <tbody>${P.rows.map(r => `<tr>${months.map(m => r[m] ? `<td>${planItemHTML(planCell(r[m], m))}</td>` : "<td></td>").join("")}</tr>`).join("")}</tbody></table></div>`;
    root.innerHTML = `
      <div class="page-head">
        <div class="page-title">월간업무일정</div>
        <div class="pl-year" data-keep><button class="btn btn-ghost btn-sm" id="pl-prev" aria-label="이전 해">◀</button><b>${y}년</b><button class="btn btn-ghost btn-sm" id="pl-next" aria-label="다음 해">▶</button></div>
        <span class="spacer"></span>
        <button class="btn btn-ghost" id="pl-back" data-keep>${SeMIS.icon("calendar", 16)}<span>일정관리</span></button>
        <button type="button" class="btn btn-ghost btn-sm no-print" data-print-btn="1" id="pl-print">${SeMIS.icon("print", 17)}<span>인쇄</span></button>
      </div>
      <div class="card pl-card">${body}
        ${P.rows.length ? '<div class="pl-foot"><span><i class="pl-dn-ex"></i>사선 = 완료</span></div>' : ""}</div>`;
    $("#pl-prev").onclick = () => { planYear = y - 1; SeMIS.renderView(); };
    $("#pl-next").onclick = () => { planYear = y + 1; SeMIS.renderView(); };
    $("#pl-back").onclick = () => { planYear = 0; SeMIS.renderView(); };
    $("#pl-print").onclick = () => {
      if (!P.rows.length) { toast(y + "년에 연간계획에 추가한 일정이 없습니다.", true); return; }
      printPlanDoc(planHTML(y));
    };
    $$(".pl-it", root).forEach(b => b.onclick = () => focusOcc(b.dataset.plEv, b.dataset.plOcc));
  }
  const planBtn = () => `<button class="btn btn-ghost" id="cal-plan">${SeMIS.icon("grid", 16)}<span>월간업무일정</span></button>`;

  /* 달력 본문만 그리기 — 머리(검색칸 · 날짜칸)는 그대로 두므로 날짜 이동 중에 입력칸이 바뀌지 않는다 */
  function paintGrid(canWrite) {
    const body = $("#cal-body");
    if (view === "day") body.innerHTML = dayHTML(canWrite);
    else if (view === "week") body.innerHTML = week3HTML(daysRange(startOfWeekMon(anchor), 7), canWrite);
    else if (view === "2week") body.innerHTML = gridHTML(daysRange(startOfWeek(anchor), 14), null, canWrite, 10, "view-2week");
    else if (view === "year") body.innerHTML = yearHTML();
    else {
      const first = anchor.slice(0, 8) + "01";
      body.innerHTML = gridHTML(daysRange(startOfWeek(first), 42), anchor.slice(0, 7), canWrite, 5, "view-month");
    }

    $$("[data-donetoggle]", body).forEach(el => el.onclick = (ev) => {
      ev.stopPropagation(); askDoneScope(el.dataset.donetoggle, el.dataset.occ);
    });
    $$("[data-ev]", body).forEach(el => el.onclick = (ev) => {
      if (justDragged()) return;                 // 드래그로 이동한 직후의 클릭은 무시
      if (ev.target.closest("[data-donetoggle],[data-igo]")) return;
      canWrite ? eventForm(el.dataset.ev, null, el.dataset.occ)
               : eventDetail(el.dataset.ev, el.dataset.occ);
    });
    $$("[data-gcal]", body).forEach(el => el.onclick = () => gcalDetail(el.dataset.gcal));
    wireInsp(body);
    $$("[data-more]", body).forEach(el => el.onclick = (ev) => {
      ev.stopPropagation();
      setAnchor(el.dataset.more); setView("day"); SeMIS.renderView();
    });
    $$("[data-gomonth]", body).forEach(el => el.onclick = () => {
      setAnchor(el.dataset.gomonth); setView("month"); SeMIS.renderView();
    });
    $$("[data-goday]", body).forEach(el => el.onclick = () => {
      setAnchor(el.dataset.goday); setView("day"); SeMIS.renderView();
    });

    if (canWrite) $$(".cal-cell", body).forEach(cell => cell.onclick = (ev) => {
      if (justDragged()) return;
      if (ev.target.closest(".cal-more,[data-ev],[data-gcal],[data-ik]")) return;
      eventForm(null, cell.dataset.day);
    });

    wireDragMove(body);                         // 끌 수 있는 칩만 붙음(일정 = 편집 권한 · 할 일 = Task 편집 권한)
  }

  SeMIS.registerModule("schedule", {
    title: "일정관리",
    render(root) {
      const canWrite = SeMIS.canEdit();
      inspReset();                                           // 점검 일정은 그릴 때마다 새로 계산
      autoRollIfAllowed();                                   // 화면 진입 시 자동 연기/연장 보정
      if (planYear) { renderPlan(root); return; }
      const assignees = assigneeList();
      if (SeMIS.isMobile && SeMIS.isMobile()) { renderMobile(root, canWrite, assignees); return; }
      root.innerHTML = `
        <div class="page-head">
          <div class="page-title">안전보안 일정관리</div>
          <span class="spacer"></span>
          ${canWrite ? '<span class="page-note no-print">일정을 드래그하여 이동 가능</span>' : ""}
          ${canWrite ? '<button class="btn btn-primary" id="cal-add">+ 일정 등록</button>' : ""}
          ${planBtn()}
        </div>
        <div class="card cal-card${fullscreen ? " cal-fullscreen" : ""}">
          <div class="cal-toolbar">
            <button class="btn btn-ghost btn-sm" id="cal-today">오늘</button>
            <button class="btn btn-ghost btn-sm" id="cal-prev" aria-label="이전">◀</button>
            <button class="btn btn-ghost btn-sm" id="cal-next" aria-label="다음">▶</button>
            <div class="cal-title" id="cal-title">${esc(rangeTitle())}</div>
            ${jumpHTML()}
            <div class="cal-tools">
            ${findHTML()}
            <div class="cal-views">${VIEWS.map(v =>
              `<button class="cal-viewbtn${view === v.id ? " active" : ""}" data-view="${v.id}">${v.label}</button>`).join("")}</div>
            ${fullscreen && canWrite ? '<button class="btn btn-primary btn-sm" id="cal-add2" title="일정 등록">+ 등록</button>' : ""}
            <button class="btn btn-ghost btn-sm cal-fsbtn" id="cal-fs" title="${fullscreen ? "전체화면 해제 (Esc)" : "전체화면으로 넓게 보기"}" aria-label="전체화면 전환">${fullscreen ? "⤡ 해제" : "⤢ 전체화면"}</button>
            </div>
          </div>
          <div class="cal-filters">
            <span class="cal-filter-label">담당자:</span>
            <button class="cal-fchip${!fAssignee ? " active" : ""}" data-assignee="">전체</button>
            ${assignees.map(a => {
              const m = memberOf(a);
              return `<button class="cal-fchip${fAssignee === a ? " active" : ""}" data-assignee="${esc(a)}">${m ? m.emoji + " " : ""}${esc(a)}</button>`;
            }).join("")}
            <span class="spacer"></span>
            <button class="cal-fchip${fHideDone ? " active" : ""}" id="cal-hidedone">완료 숨기기</button>
          </div>
          <div id="cal-body"></div>
        </div>`;

      paintGrid(canWrite);

      $("#cal-today").onclick = () => { anchor = todayISO(); SeMIS.renderView(); };
      $("#cal-prev").onclick = () => { moveAnchor(-1); SeMIS.renderView(); };
      $("#cal-next").onclick = () => { moveAnchor(1); SeMIS.renderView(); };
      $$(".cal-viewbtn").forEach(b => b.onclick = () => { setView(b.dataset.view); SeMIS.renderView(); });
      $("#cal-fs").onclick = () => { fullscreen = !fullscreen; SeMIS.renderView(); };
      $("#cal-plan").onclick = openPlan;
      if (canWrite) {
        $("#cal-add").onclick = () => eventForm(null, view === "day" ? anchor : todayISO());

        const add2 = $("#cal-add2");
        if (add2) add2.onclick = () => eventForm(null, view === "day" ? anchor : todayISO());
      }

      $$(".cal-fchip[data-assignee]").forEach(b => b.onclick = () => {
        setFilter(b.dataset.assignee, undefined); SeMIS.renderView();
      });
      $("#cal-hidedone").onclick = () => { setFilter(undefined, !fHideDone); SeMIS.renderView(); };


      wireFind();
      wireJump();

      /* 구글캘린더 백그라운드 새로고침 */
      fetchGcal(false);
    }
  });

  /* ── 외부·테스트용 공개 API ── */
  window.SemisCalendar = {
    setView, getView: () => view,
    setAnchor, getAnchor: () => anchor, reveal, whereOf, findRows, jumpTo,
    setFilter, getFilter: () => ({ assignee: fAssignee, hideDone: fHideDone }),
    moveEvent, resizeEvent, toggleDone, backSyncInsp, isInspEvent,
    inspOnDay, inspReset, goOf, inspDetail,
    occDone, setOccDone, applyOccDone, askDoneScope, occurrenceStarts, stepOccurrence,
    shiftDoneMarks, clearDoneMarks, nextOpenOccurrence, DONE_SCOPES,
    eventsOnDay, filteredEvents, assigneeList,
    splitNames, joinNames, namesOf, hasName, tagsOf, gcalForm,
    meKey, canSeePriv, isMinePriv, autoRollOne, runAutoRoll, autoRollIfAllowed,
    addDays, diffDays, startOfWeek, startOfWeekMon, rangeTitle,
    COLORS, COLOR_ALIAS, pickColor, VIEWS, team, tagOf, eventForm,
    get TEAM() { return team(); },
    REMINDER_DEFS, eventStartMs, eventStartMsFor, dueReminders, checkReminders, startReminders, stopReminders,
    REPEAT_DEFS, isRepeat, occursOn, nextOccurrence, repeatLabel,
    NTH_DEFS, nthDate, nthInfo, nthRuleOf, nthRule, nthOnOrAfter, firstOcc, firstShown,
    HOLIDAYS, isHoliday, isLeaveFor, shiftOf, baseOf, moveOccurrence, deleteOccurrence, exAdd, askMoveScope, askDeleteScope,
    planItems, planData, planCell, planHTML, openPlan, focusOcc, PLAN_STYLE,
    mapGcalItem, fetchGcal,
    _setGcalEvents(list) { gcalEvents = list || []; }
  };
})();
