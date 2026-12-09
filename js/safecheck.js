/* 안전점검 진행결과 — 월별 안전점검 지적 사항 · 사진 · 1차 / 2차 조치 결과, 월별 통계, 엑셀 가져오기, 월간 보고서.
   SeMIS.data.safetyChecks = [{ id, date, who(점검자), cat(분류), kind(위험 유형 — 비면 점검내용으로 자동), text(점검내용),
     photos[{ url, th, name, size }], r1 / r2 { st: "prog" | "done", date, note, photos[] } | null, chk(확인 필요), xk(가져온 줄 열쇠), at, by }]
   사진은 파일 함수 폴더 safety(기본 등급 = 열람 · 올리기 hq) — 원본은 긴 변 1600px, 목록용 작은 사진(th)은 360px 로 줄여 올린다 */
"use strict";

(() => {
  const { $, $$, esc, toast, openModal, closeModal, confirmModal, ui, icon } = SeMIS;
  const MOD = "safe-check";
  const KEY = "safetyChecks";
  const TITLE = "안전점검 진행결과";
  const FOLDER = "safety";
  const MAXP = 4;                     // 칸마다 사진(지적 · 1차 · 2차) — 보통 2장
  const BIG = 1600, THUMB = 360;
  const CATS = ["산업안전", "항공안전", "위험물", "시설", "기타"];
  const ST = { prog: { label: "진행중", tone: "amber" }, done: { label: "개선완료", tone: "green" } };
  /* 위험 유형 — 위에서부터 처음 맞는 것(점검내용 낱말). 화면에서 고르면 그 값이 우선 */
  const KINDS = [
    { id: "elec", label: "감전 · 전기", re: /감전|누전|전선|콘센트|분전|접지|절연|충전부|배선|멀티탭|플러그|전원|단락|활선|전기/ },
    { id: "fire", label: "화재 · 소방", re: /소화기|소화전|소방|화재|인화|불티|비산방지|폭발|소화/ },
    { id: "fall", label: "추락 · 고소작업", re: /추락|떨어짐|고소작업|안전대|안전벨트|안전고리|사다리|작업발판|과상승/ },
    { id: "sign", label: "표지 · 서류", re: /표지|표시|서류|msds|연락처|전화번호|판넬|중량제한|비상연락망|보고체계/i },
    { id: "vehicle", label: "지게차 · 차량", re: /지게차|충돌|볼라드|로더|차량|신호수|유도자|부딪힘/ },
    { id: "caught", label: "끼임 · 회전체", re: /끼임|감김|협착|회전|그라인더|방호커버|방호울/ },
    { id: "drop", label: "낙하 · 적재", re: /낙하|적재|맞음|붕괴|와이어|wire\s*rope|rack|랙|uld\s*전도/i },
    { id: "equip", label: "장비 · 시설 결함", re: /탈구|베어링|파손|균열|미작동|고장|배터리|노후/ },
    { id: "trip", label: "넘어짐 · 통로", re: /넘어짐|걸림|걸려|보행|통로|적치|롤러|roller|물기|결로|발빠짐|미끄러|낙상/i },
    { id: "hyg", label: "위생 · 청결", re: /사체|감염|위생|청소|쓰레기|폐기물|오염/ },
    { id: "etc", label: "기타" }
  ];
  const kindById = (id) => KINDS.find(k => k.id === id) || null;
  const LEAD = [[0, 0, "당일"], [1, 3, "1~3일"], [4, 7, "4~7일"], [8, 14, "8~14일"], [15, Infinity, "15일 이상"]];
  const C_CHK = "#2b59c3", C_DONE = "#0d9488", C_PREV = "#d97706";   // 점검 · 당월 조치 완료 · 지난해 (dataviz 검증기 통과 조합)

  const D = () => SeMIS.data;
  const list = () => (Array.isArray(D()[KEY]) ? D()[KEY] : []).filter(r => r && typeof r === "object" && r.id);
  const pad = (n) => String(n).padStart(2, "0");
  const isISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
  const WD = "일월화수목금토";
  const wday = (iso) => (isISO(iso) ? WD[new Date(iso + "T00:00:00Z").getUTCDay()] : "");
  const dot = (iso) => (isISO(iso) ? iso.slice(5).replace("-", ".") : "");
  const dot4 = (iso) => (isISO(iso) ? iso.replace(/-/g, ".") : "");
  const norm = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const clip = (s, n) => { const v = norm(s); return v.length > n ? v.slice(0, n - 1) + "…" : v; };
  const uid = () => "sk" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const me = () => { const u = SeMIS.user; return u ? u.name || u.id || "" : ""; };
  const dayNo = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5;
  const pct = (a, b) => (b ? Math.round(a / b * 1000) / 10 : null);
  const pctTxt = (v) => (v == null ? "-" : (Math.round(v * 10) / 10) + "%");
  let fixedToday = "";
  const todayISO = () => fixedToday || (() => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); })();
  const addDays = (iso, n) => new Date((dayNo(iso) + n) * 864e5).toISOString().slice(0, 10);

  /* ── 자료 모양 ── */
  const photosOf = (a) => (Array.isArray(a) ? a : []).filter(p => p && typeof p === "object" && typeof p.url === "string" && p.url).slice(0, MAXP);
  function stageOf(r, k) {
    const s = r && r[k];
    if (!s || typeof s !== "object") return null;
    const o = { st: s.st === "done" ? "done" : "prog", date: isISO(s.date) ? s.date : "", note: norm(s.note).slice(0, 300), photos: photosOf(s.photos) };
    return s.st || o.date || o.note || o.photos.length ? o : null;
  }
  /* 최종 상태 = 2차가 있으면 2차, 없으면 1차(조치 전 = 진행중) */
  function final(r) {
    const s = stageOf(r, "r2") || stageOf(r, "r1");
    return s ? { st: s.st, date: s.date, k: stageOf(r, "r2") ? "r2" : "r1" } : { st: "prog", date: "", k: "" };
  }
  const isDone = (r) => final(r).st === "done";
  const doneDate = (r) => { const f = final(r); return f.st === "done" ? f.date : ""; };
  function leadDays(r) {
    const d = doneDate(r);
    if (!isISO(d) || !isISO(r.date)) return null;
    const n = dayNo(d) - dayNo(r.date);
    return n >= 0 ? n : null;
  }
  function autoKind(text) { const s = String(text || ""); const k = KINDS.find(x => x.re && x.re.test(s)); return k ? k.id : "etc"; }
  const kindOf = (r) => (kindById(r && r.kind) ? r.kind : autoKind(r && r.text));
  const byDate = (a, b) => String(a.date || "").localeCompare(String(b.date || "")) || String(a.at || "").localeCompare(String(b.at || ""));

  function agg(rows) {
    const o = { n: rows.length, done: 0, prog: 0, inMonth: 0, days: 0, dayN: 0, chk: 0, rate: null, inRate: null, avg: null };
    rows.forEach(r => {
      if (r.chk) o.chk++;
      if (!isDone(r)) { o.prog++; return; }
      o.done++;
      const d = doneDate(r);
      if (isISO(d) && isISO(r.date) && d.slice(0, 7) === r.date.slice(0, 7) && d >= r.date) o.inMonth++;
      const n = leadDays(r);
      if (n != null) { o.days += n; o.dayN++; }
    });
    o.rate = pct(o.done, o.n); o.inRate = pct(o.inMonth, o.n); o.avg = o.dayN ? o.days / o.dayN : null;
    return o;
  }
  const inYM = (r, ym) => String(r.date || "").slice(0, 7) === ym;
  const inY = (r, y) => String(r.date || "").slice(0, 4) === y;
  const years = () => Array.from(new Set(list().map(r => String(r.date || "").slice(0, 4)).filter(y => /^\d{4}$/.test(y)))).sort().reverse();
  /* 그 해 월별 — 오늘 이후 달은 null(선을 잇지 않음) */
  function monthly(y) {
    const ym0 = todayISO().slice(0, 7);
    return Array.from({ length: 12 }, (_, i) => {
      const ym = y + "-" + pad(i + 1);
      return { ym, m: i + 1, fut: ym > ym0, a: agg(list().filter(r => inYM(r, ym))) };
    });
  }

  /* ── 사진 줄이기 · 올리기 ── */
  function loadImg(blob) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(blob), img = new Image();
      const t = setTimeout(() => { URL.revokeObjectURL(url); rej(new Error("timeout")); }, 20000);
      img.onload = () => { clearTimeout(t); URL.revokeObjectURL(url); res(img); };
      img.onerror = () => { clearTimeout(t); URL.revokeObjectURL(url); rej(new Error("decode")); };
      img.src = url;
    });
  }
  async function shrinkTo(img, max, q) {
    const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
    if (!w0 || !h0) throw new Error("size");
    const s = Math.min(1, max / Math.max(w0, h0));
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(w0 * s)); cv.height = Math.max(1, Math.round(h0 * s));
    const g = cv.getContext("2d");
    if (!g || !cv.toBlob) throw new Error("canvas");
    g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);   // PNG 투명 부분은 흰 바탕
    g.drawImage(img, 0, 0, cv.width, cv.height);
    const b = await new Promise(r => cv.toBlob(r, "image/jpeg", q));
    if (!b) throw new Error("blob");
    return b;
  }
  const isImgName = (n) => /\.(jpe?g|png|gif|webp|bmp|heic|heif|tiff?)$/i.test(String(n || ""));
  /* 사진 하나 → { url, th, name, size } (줄이기를 못 하면 원본 그대로 · 작은 사진 없음) */
  async function uploadPhoto(file, base) {
    if (!window.SemisSync || !SemisSync.uploadFile) throw new Error("offline");
    const name = (base || "safety_" + todayISO()) + "_" + Math.random().toString(36).slice(2, 7);
    let big = null, small = null;
    const probe = document.createElement("canvas");
    try {
      if (!probe.getContext || !probe.getContext("2d")) throw new Error("canvas");
      const img = await loadImg(file);
      big = await shrinkTo(img, BIG, 0.82);
      small = await shrinkTo(img, THUMB, 0.74);
    } catch (e) { big = null; small = null; }
    const mk = (b, n) => { try { return new File([b], n, { type: "image/jpeg" }); } catch (e) { b.name = n; return b; } };
    const main = big ? mk(big, name + ".jpg") : file;
    const up = await SemisSync.uploadFile(main, FOLDER);
    let th = "";
    if (small) { try { th = (await SemisSync.uploadFile(mk(small, name + "_s.jpg"), FOLDER)).url || ""; } catch (e) { th = ""; } }
    return { url: up.url, th, name: (file && file.name) || main.name, size: up.size || main.size || 0 };
  }

  /* ── 화면 상태 ── */
  let yearF = null, monF = null, stF = "", kindF = "", q = "";
  function ensureState() {
    const ys = years(), t = todayISO(), ty = t.slice(0, 4);
    if (yearF === null || (yearF && ys.indexOf(yearF) < 0)) yearF = ys.indexOf(ty) >= 0 ? ty : (ys[0] || ty);
    if (monF === null) {
      const has = (m) => list().some(r => inYM(r, yearF + "-" + m));
      const cm = t.slice(5, 7);
      monF = yearF === ty && has(cm) ? cm : (Array.from({ length: 12 }, (_, i) => pad(12 - i)).find(has) || (yearF === ty ? cm : ""));
    }
  }
  const hay = (r) => [r.text, r.who, r.cat, (kindById(kindOf(r)) || {}).label, ST[final(r).st].label, r.date, dot(r.date),
    (stageOf(r, "r1") || {}).note, (stageOf(r, "r2") || {}).note].join(" ").toLowerCase();
  const scopeRows = () => list().filter(r => inY(r, yearF) && (!monF || inYM(r, yearF + "-" + monF)) && (!kindF || kindOf(r) === kindF)
    && (!q || hay(r).indexOf(q.toLowerCase()) >= 0));
  const stOK = (r) => !stF || (stF === "chk" ? !!r.chk : final(r).st === stF);
  const scopeLabel = () => yearF + "년" + (monF ? " " + Number(monF) + "월" : "");

  /* ── 대시보드 ── */
  function legendHTML(items) {
    return `<div class="sd-legend">${items.map(x => `<span><i style="--c:${x.color}"></i>${esc(x.name)}</span>`).join("")}</div>`;
  }
  function lineHTML(ms) {
    const SD = window.SemisSecDash;
    if (!SD || !SD.lineChart) return "";
    const pts = (f) => ms.map(x => [x.m, x.fut ? null : f(x.a)]);
    /* 두 선 = 점검 건수 · 그 달 안에 끝낸 건수(당월 조치 완료) — 전체 완료는 거의 점검과 겹쳐 선으로는 구별이 안 됨(표 · 말풍선에) */
    const series = [{ key: "n", name: "점검", color: C_CHK, pts: pts(a => a.n) }, { key: "in", name: "당월 조치 완료", color: C_DONE, pts: pts(a => a.inMonth) }];
    const html = SD.lineChart({ id: "skc-trend", series, x0: 0.6, x1: 12.4, yMin: 0, markers: "all", h: 150, fmt: (v) => String(Math.round(v)),
      xTicks: [1, 3, 5, 7, 9, 11].map(m => ({ t: m, label: m + "월" })), label: yearF + "년 월별 점검 · 당월 조치 완료 " + ms.filter(x => !x.fut).map(x => x.m + "월 " + x.a.n + "건 당월 완료 " + x.a.inMonth).join(", ") });
    const ch = SD.charts && SD.charts["skc-trend"];
    if (ch) {
      ch.idx = ms.map(x => x.m);
      ch.tip = (i) => { const x = ms[i]; return `<b>${yearF}년 ${x.m}월</b>` + (x.fut ? "<span>-</span>"
        : `<span><i style="--c:${C_CHK}"></i>점검 <b class="mono">${x.a.n}</b></span><span><i style="--c:${C_DONE}"></i>당월 조치 완료 <b class="mono">${x.a.inMonth}</b></span>` + (x.a.n ? `<span>지금까지 완료 <b class="mono">${x.a.done}</b> · ${pctTxt(x.a.rate)}</span>` : "")); };
    }
    return html;
  }
  function monthTableHTML(ms, tot) {
    const cell = (x, f) => `<td class="mono${x && x.fut ? " skc-fut" : ""}">${x && x.fut ? "" : f(x ? x.a : tot)}</td>`;
    const row = (lb, f) => `<tr><th scope="row">${lb}</th>${ms.map(x => cell(x, f)).join("")}${cell(null, f)}</tr>`;
    return `<div class="table-wrap skc-mt-wrap"><table class="tbl tbl-keep skc-mt" data-no-stack>
      <thead><tr><th></th>${ms.map(x => `<th class="mono">${x.m}월</th>`).join("")}<th>합계</th></tr></thead>
      <tbody>${row("점검", a => a.n)}${row("조치 완료", a => a.done)}${row("진행", a => a.prog || (a.n ? 0 : ""))}
        ${row("조치 완료율", a => (a.n ? pctTxt(a.rate) : ""))}${row("당월 완료율", a => (a.n ? pctTxt(a.inRate) : ""))}</tbody></table></div>`;
  }
  function hbars(rows, sel) {
    const mx = Math.max(1, ...rows.map(x => x.v));
    return `<div class="sd-bars skc-bars">${rows.map(x => `<${x.id ? "button type=\"button\"" : "div"} class="av-row sd-hb skc-hb${x.id && sel === x.id ? " on" : ""}"${x.id ? ` data-skckind="${esc(x.id)}" aria-pressed="${sel === x.id}"` : ""} data-tt="${esc(x.tt || (x.label + " " + x.v + "건"))}">
        <span class="av-lb">${esc(x.label)}</span><span class="av-track"><i class="av-bar" style="width:${Math.max(x.v ? 1 : 0, x.v / mx * 100).toFixed(1)}%"></i></span>
        <span class="av-v mono">${x.v}</span><span class="av-s mono">${esc(x.sub || "")}</span></${x.id ? "button" : "div"}>`).join("")}</div>`;
  }
  function kindRows(rows) {
    const n = rows.length;
    return KINDS.map(k => {
      const rs = rows.filter(r => kindOf(r) === k.id), a = agg(rs);
      return { id: k.id, label: k.label, v: rs.length, sub: n ? pctTxt(pct(rs.length, n)) : "", tt: k.label + " " + rs.length + "건 · 진행 " + a.prog + "건" };
    }).filter(x => x.v).sort((a, b) => b.v - a.v);
  }
  function leadRows(rows) {
    const ds = rows.map(leadDays).filter(n => n != null), n = ds.length;
    const out = LEAD.map(([a, b, lb]) => { const v = ds.filter(d => d >= a && d <= b).length; return { label: lb, v, sub: n ? pctTxt(pct(v, n)) : "" }; });
    const prog = rows.filter(r => !isDone(r)).length;
    if (prog) out.push({ label: "진행 중", v: prog, sub: "" });
    return out;
  }
  function yoyHTML(cur, prev, y) {
    const mx = Math.max(1, ...cur.map(x => x.a.n), ...prev.map(x => x.a.n));
    const py = String(+y - 1);
    const last = cur.filter(x => !x.fut).length;
    const sumC = cur.slice(0, last).reduce((s, x) => s + x.a.n, 0), sumP = prev.slice(0, last).reduce((s, x) => s + x.a.n, 0);
    const chg = sumP ? Math.round((sumC - sumP) / sumP * 1000) / 10 : null;
    return `<div class="sd-grid-b skc-yoy-box"><div class="sd-ph"><b>지난해 같은 달 대비</b>${legendHTML([{ name: py + "년", color: C_PREV }, { name: y + "년", color: C_CHK }])}</div>
      <div class="skc-yoy" role="img" aria-label="${esc("월별 점검 건수 " + py + "년 대 " + y + "년 " + cur.map((x, i) => x.m + "월 " + prev[i].a.n + " 대 " + (x.fut ? "-" : x.a.n)).join(", "))}">
        <div class="skc-yoy-plot">${cur.map((x, i) => {
          const p = prev[i].a.n, c = x.fut ? null : x.a.n;
          return `<div class="skc-yoy-col" data-tt="${esc(x.m + "월 · " + py + "년 " + p + "건 · " + y + "년 " + (c == null ? "-" : c + "건"))}" tabindex="-1">
            <span class="skc-yoy-bar prev" style="height:${(p / mx * 100).toFixed(1)}%"></span>
            <span class="skc-yoy-bar cur" style="height:${c == null ? 0 : (c / mx * 100).toFixed(1)}%">${c ? `<em class="mono">${c}</em>` : ""}</span></div>`;
        }).join("")}</div>
        <div class="skc-yoy-x">${cur.map(x => `<span>${x.m}월</span>`).join("")}</div></div>
      <p class="sd-foot">${y}년 1~${last}월 <b class="mono">${sumC}</b>건 · ${py}년 같은 기간 <b class="mono">${sumP}</b>건${chg == null ? "" : ` (${chg > 0 ? "+" : ""}${chg}%)`}</p></div>`;
  }
  function dashHTML() {
    const ms = monthly(yearF);
    const yr = list().filter(r => inY(r, yearF));
    const prev = monthly(String(+yearF - 1));
    const hasPrev = prev.some(x => x.a.n);
    const ys = years();
    return `<section class="card sd-card skc-dash" id="skc-dash" aria-label="월별 현황">
      <h2 class="card-title"><span class="ct-t">월별 현황</span><span class="dc-meta">${esc(yearF)}년 · 점검일 기준</span><span class="spacer"></span>
        ${ys.length > 1 ? `<div class="seg" role="group" aria-label="연도">${ys.slice().reverse().map(v => `<button type="button" class="seg-btn" data-skcy="${esc(v)}" aria-pressed="${v === yearF}">${esc(v)}</button>`).join("")}</div>` : ""}</h2>
      ${yr.length ? `<div class="sd-grid">
        <div class="sd-pane"><div class="sd-ph"><b>월별 추이</b>${legendHTML([{ name: "점검", color: C_CHK }, { name: "당월 조치 완료", color: C_DONE }])}</div>
          ${lineHTML(ms)}</div>
        <div class="sd-pane"><div class="sd-ph"><b>위험 유형</b><span class="dc-meta">점검내용 기준 자동 분류</span></div>${hbars(kindRows(yr), kindF)}
          <div class="sd-ph skc-ph2"><b>조치 기간</b><span class="dc-meta">점검일 → 완료일</span></div>${hbars(leadRows(yr))}</div>
      </div>${monthTableHTML(ms, agg(yr))}${hasPrev ? yoyHTML(ms, prev, yearF) : ""}` : ui.empty(yearF + "년 점검 기록이 없습니다.")}
    </section>`;
  }

  /* ── 목록 ── */
  const thumbs = (r, k, ps) => (ps.length ? `<span class="skc-th">${ps.map((p, i) => `<button type="button" class="skc-tn" data-skcimg="${esc(r.id)}|${k}|${i}" data-hint="사진 · 조치 나란히 보기"><img src="${esc(p.th || p.url)}" alt=""${monF ? "" : ' loading="lazy"'}></button>`).join("")}</span>` : "");
  function stageCell(r, k) {
    const s = stageOf(r, k);
    if (!s) return k === "r1" ? '<span class="cell-sub">조치 전</span>' : '<span class="cell-sub">-</span>';
    return `<div class="skc-st">${ui.chip(ST[s.st].label, ST[s.st].tone)}${s.date ? `<span class="mono">${esc(dot(s.date))}</span>` : ""}</div>
      ${s.note ? `<div class="cell-sub skc-note">${esc(s.note)}</div>` : ""}${thumbs(r, k, s.photos)}`;
  }
  function monthsHTML() {
    const ym0 = todayISO().slice(0, 7);
    const rows = list().filter(r => inY(r, yearF) && (!kindF || kindOf(r) === kindF));
    const cs = Array.from({ length: 12 }, (_, i) => agg(rows.filter(r => inYM(r, yearF + "-" + pad(i + 1)))));
    const mx = Math.max(1, ...cs.map(c => c.n));
    return `<div class="skc-months" role="group" aria-label="${esc(yearF)}년 월">
      <button type="button" class="skc-m skc-all${!monF ? " on" : ""}" data-skcm="" aria-pressed="${!monF}"><b class="mono">${rows.length}</b><span>전체</span></button>
      ${cs.map((c, i) => {
        const mm = pad(i + 1);
        return `<button type="button" class="skc-m${monF === mm ? " on" : ""}${yearF + "-" + mm > ym0 ? " is-fut" : ""}" data-skcm="${mm}" aria-pressed="${monF === mm}">
          <span class="skc-m-bar" aria-hidden="true"><i style="height:${Math.round(c.n / mx * 100)}%"></i><i class="p" style="height:${Math.round(c.prog / mx * 100)}%"></i></span><b class="mono">${c.n}</b><span>${i + 1}월</span>${c.prog ? `<em>진행 ${c.prog}</em>` : ""}</button>`;
      }).join("")}</div>`;
  }
  function tableHTML() {
    const base = scopeRows();
    const a = agg(base);
    const rs = base.filter(stOK).sort(byDate);
    if (!monF) rs.reverse();
    const kl = kindF ? (kindById(kindF) || {}).label : "";
    const chips = [{ id: "", label: "전체", n: a.n }, { id: "prog", label: "진행중", n: a.prog }, { id: "done", label: "개선완료", n: a.done }]
      .concat(a.chk || stF === "chk" ? [{ id: "chk", label: "확인 필요", n: a.chk }] : []);
    return `<div class="toolbar">${ui.search("skc-q", "점검내용 · 점검자 · 조치 설명 검색", q)}</div>
      ${monthsHTML()}
      <div class="sx-types" role="group" aria-label="상태">${chips.map(s => `<button type="button" class="sx-type${stF === s.id ? " on" : ""}" data-skcs="${s.id}" aria-pressed="${stF === s.id}"><span>${s.label}</span><b class="mono">${s.n}</b></button>`).join("")}
        ${kl ? `<button type="button" class="sx-type on skc-kf" data-skckind="${esc(kindF)}" aria-pressed="true" data-hint="위험 유형 거르기 풀기"><span>${esc(kl)}</span>${icon("x", 14)}</button>` : ""}</div>
      <p class="skc-sum"><span>${esc(scopeLabel())}</span><span>점검 <b class="mono">${a.n}</b>건</span><span>조치 완료 <b class="mono">${a.done}</b>건</span><span>완료율 <b class="mono">${pctTxt(a.rate)}</b></span>${a.avg == null ? "" : `<span>평균 조치 <b class="mono">${Math.round(a.avg * 10) / 10}</b>일</span>`}</p>
      <div id="skc-list">${rs.length ? `<div class="table-wrap"><table class="tbl skc-tbl">
        <thead><tr><th class="c-no">번호</th><th>점검일</th><th>점검자</th><th>점검내용</th><th>사진</th><th>1차 조치</th><th>2차 조치</th></tr></thead>
        <tbody>${rs.map((r, i) => {
          const kd = kindById(kindOf(r));
          return `<tr data-skr="${esc(r.id)}" class="is-click${isDone(r) ? "" : " is-open"}">
          <td class="mono c-no">${i + 1}</td>
          <td class="mono c-date">${esc(dot(r.date) || "-")} <span class="skc-wd">${wday(r.date)}</span></td>
          <td class="c-who">${esc(r.who || "-")}</td>
          <td data-role="title" class="c-text"><div class="skc-text">${esc(norm(r.text) || "-")}</div>
            <div class="skc-tags">${kd ? `<span class="skc-kind">${esc(kd.label)}</span>` : ""}${r.cat && r.cat !== "산업안전" ? `<span class="skc-kind">${esc(r.cat)}</span>` : ""}${r.chk ? ui.chip("확인 필요", "red") : ""}</div></td>
          <td class="c-ph">${thumbs(r, "p0", photosOf(r.photos)) || '<span class="cell-sub">-</span>'}</td>
          <td class="c-st">${stageCell(r, "r1")}</td><td class="c-st">${stageCell(r, "r2")}</td></tr>`;
        }).join("")}</tbody></table></div>`
        : ui.empty(q || stF || kindF ? "조건에 맞는 점검 기록이 없습니다." : scopeLabel() + " 점검 기록이 없습니다.")}</div>`;
  }

  /* ── 사진 보기 ── */
  function photoList(r, k) { return k === "p0" ? photosOf(r.photos) : ((stageOf(r, k) || {}).photos || []); }
  const SLOT_NAME = { p0: "지적 사진", r1: "1차 조치", r2: "2차 조치" };
  function openPhoto(id, k, i) {
    const r = list().find(x => x.id === id);
    if (!r || !window.SemisFiles) return;
    const ps = photoList(r, k);
    /* kind 를 주지 않으면 첨부 뷰어가 '미리보기 지원 안 함'으로 그린다 */
    SemisFiles.open(ps.map((p, n) => ({ url: p.url, kind: "image", name: (dot(r.date) + " " + SLOT_NAME[k] + " " + (n + 1)).trim() + ".jpg" })), Number(i) || 0);
  }

  /* ── 나란히 보기 — 지적 사진 · 1차 조치 · 2차 조치를 한 화면에. ◀ ▶(← →) = 목록에 보이는 앞뒤 점검, 사진을 누르면 크게(첨부 뷰어) ── */
  const cmp = { ids: [], i: 0, pick: {} };
  function cmpEl() {
    let d = document.getElementById("skc-cmp");
    if (d) return d;
    d = document.createElement("dialog");
    d.id = "skc-cmp"; d.className = "skc-cmp";
    d.setAttribute("closedby", "any"); d.setAttribute("aria-labelledby", "skc-cmp-t");
    document.body.appendChild(d);
    d.addEventListener("click", (ev) => {
      if (ev.target === d) { cmpClose(); return; }
      const b = ev.target.closest("[data-cmp]");
      if (!b) return;
      const a = b.dataset.cmp;
      if (a === "close") cmpClose();
      else if (a === "prev") cmpStep(-1);
      else if (a === "next") cmpStep(1);
      else if (a === "pick") { cmp.pick[b.dataset.k] = Number(b.dataset.i) || 0; cmpPaint(); }
      else if (a === "zoom") openPhoto(cmp.ids[cmp.i], b.dataset.k, b.dataset.i);
      else if (a === "edit" || a === "act") {
        const id = cmp.ids[cmp.i], r = list().find(x => x.id === id);
        cmpClose(); closeModal();
        if (r) form(id, a === "act" ? { focus: stageOf(r, "r1") ? "r2" : "r1" } : null);
      }
    });
    d.addEventListener("keydown", (ev) => {
      if (ev.target && /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName)) return;
      if (ev.key === "ArrowLeft") { ev.preventDefault(); cmpStep(-1); }
      else if (ev.key === "ArrowRight") { ev.preventDefault(); cmpStep(1); }
    });
    d.addEventListener("close", () => document.documentElement.classList.remove("skc-cmp-open"));
    return d;
  }
  function cmpClose() {
    const d = document.getElementById("skc-cmp");
    if (!d) return;
    try { if (typeof d.close === "function" && d.open) d.close(); } catch (e) { /* noop */ }
    d.removeAttribute("open");
    document.documentElement.classList.remove("skc-cmp-open");
  }
  function cmpStep(n) {
    if (cmp.ids.length < 2) return;
    cmp.i = (cmp.i + n + cmp.ids.length) % cmp.ids.length;
    cmp.pick = {};
    cmpPaint();
  }
  function cmpPaint() {
    const d = cmpEl();
    const r = list().find(x => x.id === cmp.ids[cmp.i]);
    if (!r) { cmpClose(); return; }
    const f = final(r), kd = kindById(kindOf(r)), canW = SeMIS.canEdit();
    const cols = [["p0", "지적 사진"], ["r1", "1차 조치"]].concat(stageOf(r, "r2") ? [["r2", "2차 조치"]] : []);
    const col = ([k, lb]) => {
      const s = k === "p0" ? null : stageOf(r, k), ps = photoList(r, k);
      const at = Math.min(cmp.pick[k] || 0, Math.max(0, ps.length - 1)), p = ps[at];
      const head = k === "p0" ? `<span class="skc-cmp-d mono">${esc(dot4(r.date))}</span>`
        : s ? `${ui.chip(ST[s.st].label, ST[s.st].tone)}${s.date ? `<span class="skc-cmp-d mono">${esc(dot4(s.date))}</span>` : ""}` : `<span class="skc-cmp-d">조치 전</span>`;
      return `<section class="skc-cmp-c" data-col="${k}"><div class="skc-cmp-ch"><b>${lb}</b>${head}</div>
        <div class="skc-cmp-ph">${p ? `<button type="button" class="skc-cmp-img" data-cmp="zoom" data-k="${k}" data-i="${at}" data-hint="크게 보기"><img src="${esc(p.url)}" alt="${esc(lb + " " + (at + 1))}"></button>`
          : `<div class="skc-cmp-none">${icon("image", 28)}<span>${k !== "p0" && !s ? "조치 전" : "사진 없음"}</span></div>`}</div>
        ${ps.length > 1 ? `<div class="skc-cmp-ths">${ps.map((x, i) => `<button type="button" class="skc-cmp-tn${i === at ? " on" : ""}" data-cmp="pick" data-k="${k}" data-i="${i}" aria-pressed="${i === at}" aria-label="${esc(lb + " " + (i + 1))}"><img src="${esc(x.th || x.url)}" alt=""></button>`).join("")}</div>` : ""}
        ${s && s.note ? `<p class="skc-cmp-n">${esc(s.note)}</p>` : ""}</section>`;
    };
    const many = cmp.ids.length > 1;
    d.innerHTML = `<div class="skc-cmp-bar">
        <div class="skc-cmp-tt"><b id="skc-cmp-t">${esc(dot4(r.date))} (${wday(r.date)}) · ${esc(r.who || "점검자 미기재")}</b>${ui.chip(ST[f.st].label, ST[f.st].tone)}${r.chk ? ui.chip("확인 필요", "red") : ""}</div>
        <div class="fv-acts">${many ? `<button type="button" class="fv-btn fv-ico skc-cmp-prev" data-cmp="prev" aria-label="이전 점검">${icon("chevron", 20)}</button><span class="fv-pos mono" aria-live="polite">${cmp.i + 1} / ${cmp.ids.length}</span><button type="button" class="fv-btn fv-ico" data-cmp="next" aria-label="다음 점검">${icon("chevron", 20)}</button>` : ""}
          ${canW ? (f.st === "done" ? `<button type="button" class="fv-btn" data-cmp="edit">${icon("edit", 16)}<span>수정</span></button>` : `<button type="button" class="fv-btn fv-primary" data-cmp="act">${icon("plus", 16)}<span>조치 입력</span></button>`) : ""}
          <button type="button" class="fv-btn fv-ico" data-cmp="close" aria-label="닫기">${icon("x", 20)}</button></div>
      </div>
      <p class="skc-cmp-x">${esc(norm(r.text))}${kd ? ` <span class="skc-kind">${esc(kd.label)}</span>` : ""}</p>
      <div class="skc-cmp-g" style="--n:${cols.length}">${cols.map(col).join("")}</div>`;
  }
  /* 목록에 보이는 순서대로 앞뒤 이동 — 목록 밖에서 열면 그 한 건만 */
  function openCompare(id, k, i) {
    if (!list().some(x => x.id === id)) return;
    const ids = Array.from(document.querySelectorAll("#skc-list tr[data-skr]")).map(tr => tr.dataset.skr);
    cmp.ids = ids.indexOf(id) >= 0 ? ids : [id];
    cmp.i = cmp.ids.indexOf(id);
    cmp.pick = {};
    if (k) cmp.pick[k] = Number(i) || 0;
    const d = cmpEl();
    cmpPaint();
    if (!d.open) {
      try { if (typeof d.showModal === "function") d.showModal(); else d.setAttribute("open", ""); } catch (e) { d.setAttribute("open", ""); }
    }
    document.documentElement.classList.add("skc-cmp-open");
    const nb = d.querySelector('[data-cmp="close"]'); if (nb && nb.focus) nb.focus();
  }

  /* ── 상세 ── */
  function view(id) {
    const r = list().find(x => x.id === id);
    if (!r) return;
    const f = final(r), canW = SeMIS.canEdit(), kd = kindById(kindOf(r));
    const grid = (k, ps) => (ps.length ? `<div class="skc-pg">${ps.map((p, i) => `<button type="button" class="skc-pv" data-skcimg="${esc(r.id)}|${k}|${i}"><img src="${esc(p.th || p.url)}" alt="${esc(SLOT_NAME[k] + " " + (i + 1))}"></button>`).join("")}</div>` : "");
    const stage = (k, lb) => {
      const s = stageOf(r, k);
      if (!s) return "";
      return `<section class="skc-vs"><h4>${lb} ${ui.chip(ST[s.st].label, ST[s.st].tone)}${s.date ? ` <span class="mono">${esc(dot4(s.date))}</span>` : ""}</h4>
        ${s.note ? `<p>${esc(s.note)}</p>` : ""}${grid(k, s.photos)}</section>`;
    };
    const ld = leadDays(r);
    openModal(`<h3>${esc(dot4(r.date))} (${wday(r.date)}) · ${esc(r.who || "점검자 미기재")} ${ui.chip(ST[f.st].label, ST[f.st].tone)}${r.chk ? " " + ui.chip("확인 필요", "red") : ""}</h3>
      <div class="skc-view">
        <p class="skc-vt">${esc(norm(r.text))}</p>
        <p class="skc-vm">${esc([r.cat, kd ? kd.label : ""].filter(Boolean).join(" · "))}${ld != null ? ` · 조치 ${ld}일` : ""}</p>
        ${grid("p0", photosOf(r.photos))}
        ${stage("r1", "1차 조치") || '<p class="cell-sub">조치 결과가 아직 없습니다.</p>'}${stage("r2", "2차 조치")}
      </div>
      <div class="modal-actions">${canW ? '<button type="button" class="link-btn" data-act="edit">수정</button><span class="spacer" style="flex:1"></span>' : ""}
        <button type="button" class="btn btn-ghost" data-act="cancel">닫기</button>${canW && f.st !== "done" ? '<button type="button" class="btn btn-primary" data-act="act">조치 입력</button>' : ""}</div>`, { wide: true });
    $$("#modal-box [data-skcimg]").forEach(b => b.onclick = () => { const [a, k, i] = b.dataset.skcimg.split("|"); openCompare(a, k, i); });
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    const e = $("#modal-box [data-act=edit]"); if (e) e.onclick = () => form(id);
    const ac = $("#modal-box [data-act=act]"); if (ac) ac.onclick = () => form(id, { focus: stageOf(r, "r1") ? "r2" : "r1" });
  }

  /* ── 입력 ── */
  function freq(key) {
    const m = new Map();
    list().slice().sort(byDate).reverse().slice(0, 300).forEach(r => { const v = norm(r[key]); if (v) m.set(v, (m.get(v) || 0) + 1); });
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko")).map(x => x[0]);
  }
  /* 사진 칸 — st.p[k] 배열을 그리고 고친다. 올리는 중인 사진은 st.busy 로 센다 */
  function slotsHTML(st, k) {
    const ps = st.p[k], wait = st.wait[k] || 0;
    return `<div class="skc-slots" data-slots="${k}">
      ${ps.map((p, i) => `<div class="skc-slot has"><img src="${esc(p.th || p.url)}" alt="${esc(SLOT_NAME[k] + " " + (i + 1))}"><button type="button" class="skc-rm" data-skcrm="${k}|${i}" aria-label="${esc(SLOT_NAME[k] + " " + (i + 1))} 빼기">${icon("x", 14)}</button></div>`).join("")}
      ${Array.from({ length: wait }, () => '<div class="skc-slot is-busy" role="status"><span class="cfe-spin" aria-hidden="true"></span><span class="sr-only">올리는 중</span></div>').join("")}
      ${ps.length + wait < MAXP ? `<button type="button" class="skc-slot add" data-skcadd="${k}">${icon("image", 20)}<span>사진</span></button>` : ""}
      <input type="file" accept="image/*" multiple hidden data-skcfile="${k}"></div>`;
  }
  function stageHTML(st, k, lb) {
    const s = st.s[k];
    return `<fieldset class="skc-stage" data-stage="${k}"><legend>${lb}</legend>
      <div class="skc-stage-row">
        <div class="seg" role="group" aria-label="${lb} 상태">${["prog", "done"].map(v => `<button type="button" class="seg-btn" data-skcst="${k}|${v}" aria-pressed="${s.st === v}">${ST[v].label}</button>`).join("")}</div>
        <div class="form-row skc-sd"><label for="skc-${k}-date">${s.st === "done" ? "완료일" : "조치일"}</label><input id="skc-${k}-date" type="date" value="${esc(s.date)}"></div>
        <div class="form-row skc-sn"><label for="skc-${k}-note">설명</label><input id="skc-${k}-note" maxlength="200" autocomplete="off" value="${esc(s.note)}" placeholder="예: 안전교육 실시 · 시정 지시"></div>
      </div>${slotsHTML(st, k)}</fieldset>`;
  }
  function form(id, opt) {
    if (!SeMIS.canEdit()) return;
    opt = opt || {};
    const c = id ? list().find(x => x.id === id) : null;
    const base = opt.keep || {};
    const blankStage = () => ({ st: "prog", date: "", note: "" });
    const fromStage = (k) => { const s = c && stageOf(c, k); return s ? { st: s.st, date: s.date, note: s.note } : blankStage(); };
    const st = {
      p: { p0: c ? photosOf(c.photos).slice() : [], r1: c ? ((stageOf(c, "r1") || {}).photos || []).slice() : [], r2: c ? ((stageOf(c, "r2") || {}).photos || []).slice() : [] },
      s: { r1: fromStage("r1"), r2: fromStage("r2") },
      on2: !!(c && stageOf(c, "r2")) || opt.focus === "r2",
      on1: true,
      wait: { p0: 0, r1: 0, r2: 0 }, jobs: []
    };
    const v = { date: c ? c.date : (base.date || todayISO()), who: c ? c.who || "" : (base.who || ""), cat: c ? c.cat || "산업안전" : (base.cat || "산업안전"),
      kind: c && kindById(c.kind) ? c.kind : "", text: c ? norm(c.text) : "" };
    const whos = freq("who");
    const t = todayISO();
    openModal(`<h3>${c ? "점검 수정" : "점검 등록"}</h3>
      <div class="skc-form">
      <div class="form-grid skc-g4">
        <div class="form-row"><label for="skc-date">점검일</label><input id="skc-date" type="date" value="${esc(v.date)}"></div>
        <div class="form-row"><label for="skc-who">점검자</label><input id="skc-who" maxlength="40" autocomplete="off" list="skc-dl-who" value="${esc(v.who)}"></div>
        <div class="form-row"><label for="skc-cat">분류</label><select id="skc-cat">${Array.from(new Set(CATS.concat(v.cat ? [v.cat] : []))).map(x => `<option${x === v.cat ? " selected" : ""}>${esc(x)}</option>`).join("")}</select></div>
        <div class="form-row"><label for="skc-kind">위험 유형</label><select id="skc-kind"><option value="">자동</option>${KINDS.map(k => `<option value="${k.id}"${k.id === v.kind ? " selected" : ""}>${esc(k.label)}</option>`).join("")}</select></div>
      </div>
      <datalist id="skc-dl-who">${whos.slice(0, 30).map(x => `<option value="${esc(x)}">`).join("")}</datalist>
      <div class="skc-quick">${[["오늘", t], ["어제", addDays(t, -1)]].map(([lb, d]) => `<button type="button" class="skc-qb" data-skcday="${d}">${lb}</button>`).join("")}
        ${whos.length ? '<span class="skc-qs" aria-hidden="true"></span>' : ""}${whos.slice(0, 6).map(x => `<button type="button" class="skc-qb" data-skcwho="${esc(x)}">${esc(x)}</button>`).join("")}</div>
      <div class="form-row"><label for="skc-text">점검내용</label><textarea id="skc-text" rows="3" maxlength="1000" placeholder="지적 사항과 위험 요인">${esc(v.text)}</textarea></div>
      <div class="skc-fs"><div class="skc-fs-h">지적 사진</div><div data-slotbox="p0">${slotsHTML(st, "p0")}</div></div>
      <div id="skc-stages"></div>
      </div>
      <div class="modal-actions">${c ? '<button type="button" class="link-btn danger" data-act="del">삭제</button><span class="spacer" style="flex:1"></span>' : ""}
        <button type="button" class="btn btn-ghost" data-act="cancel">취소</button>${c ? "" : '<button type="button" class="btn btn-ghost" data-act="more">저장 후 이어서 입력</button>'}<button type="button" class="btn btn-primary" data-act="ok">저장</button></div>`, { wide: true, sticky: true });
    const box = $("#modal-box");
    const read = () => {
      ["r1", "r2"].forEach(k => {
        const d = $("#skc-" + k + "-date"), n = $("#skc-" + k + "-note");
        if (d) st.s[k].date = d.value; if (n) st.s[k].note = n.value;
      });
    };
    const paintStages = (fresh) => {
      if (!fresh) read();
      const host = $("#skc-stages");
      host.innerHTML = (st.on1 ? stageHTML(st, "r1", "1차 조치") : `<button type="button" class="skc-addst" data-skcon="r1">${icon("plus", 16)}<span>1차 조치 결과 입력</span></button>`)
        + (st.on1 ? (st.on2 ? stageHTML(st, "r2", "2차 조치") : `<button type="button" class="skc-addst" data-skcon="r2">${icon("plus", 16)}<span>2차 조치 추가</span></button>`) : "");
      wireStages();
    };
    const paintSlots = (k) => {
      const h = k === "p0" ? $('[data-slotbox="p0"]', box) : $(`[data-stage="${k}"]`, box);
      if (!h) return;
      const old = $(`[data-slots="${k}"]`, h);
      if (!old) return;
      const tmp = document.createElement("div"); tmp.innerHTML = slotsHTML(st, k);
      old.replaceWith(tmp.firstElementChild);
      wireSlots(k);
    };
    function addFiles(k, files) {
      const fl = Array.from(files || []).filter(f => f && (/^image\//.test(f.type || "") || isImgName(f.name)));
      if (!fl.length) { if ((files || []).length) toast("사진 파일만 올릴 수 있습니다.", true); return; }
      const room = MAXP - st.p[k].length - (st.wait[k] || 0);
      if (room <= 0) { toast(SLOT_NAME[k] + "은 " + MAXP + "장까지입니다.", true); return; }
      if (fl.length > room) toast(MAXP + "장까지라 " + room + "장만 올립니다.");
      const dt = (($("#skc-date") || {}).value || todayISO()).replace(/-/g, "");
      fl.slice(0, room).forEach(f => {
        st.wait[k]++;
        const job = uploadPhoto(f, "safety_" + dt + "_" + k).then(p => { st.p[k].push(p); })
          .catch(() => { toast("사진을 올리지 못했습니다: " + (f.name || ""), true); })
          .finally(() => { st.wait[k]--; if (box.isConnected) paintSlots(k); });
        st.jobs.push(job);
      });
      paintSlots(k);
    }
    function wireSlots(k) {
      const h = $(`[data-slots="${k}"]`, box);
      if (!h) return;
      const inp = $(`[data-skcfile="${k}"]`, h);
      const add = $(`[data-skcadd="${k}"]`, h);
      if (add && inp) add.onclick = () => inp.click();
      if (inp) inp.onchange = () => { const fl = Array.from(inp.files || []); inp.value = ""; addFiles(k, fl); };
      $$("[data-skcrm]", h).forEach(b => b.onclick = () => { st.p[k].splice(Number(b.dataset.skcrm.split("|")[1]), 1); paintSlots(k); });
      h.ondragover = (e) => { e.preventDefault(); h.classList.add("is-drop"); };
      h.ondragleave = () => h.classList.remove("is-drop");
      h.ondrop = (e) => { e.preventDefault(); h.classList.remove("is-drop"); addFiles(k, e.dataTransfer && e.dataTransfer.files); };
    }
    function wireStages() {
      $$("[data-skcon]", box).forEach(b => b.onclick = () => { if (b.dataset.skcon === "r1") st.on1 = true; else st.on2 = true; paintStages(); const d = $("#skc-" + b.dataset.skcon + "-note"); if (d) d.focus(); });
      $$("[data-skcst]", box).forEach(b => b.onclick = () => {
        read();
        const [k, val] = b.dataset.skcst.split("|");
        st.s[k].st = val;
        if (val === "done" && !st.s[k].date) st.s[k].date = todayISO();
        paintStages(true);
      });
      ["r1", "r2"].forEach(wireSlots);
    }
    wireSlots("p0");
    paintStages();
    /* 붙여넣기(캡처 사진) — 포커스가 있는 칸, 없으면 지적 사진 */
    box.addEventListener("paste", (e) => {
      const items = Array.from((e.clipboardData && e.clipboardData.files) || []);
      if (!items.length) return;
      const fs = e.target && e.target.closest ? e.target.closest("[data-stage]") : null;
      e.preventDefault();
      addFiles(fs ? fs.dataset.stage : "p0", items);
    });
    $$("[data-skcday]", box).forEach(b => b.onclick = () => { $("#skc-date").value = b.dataset.skcday; });
    $$("[data-skcwho]", box).forEach(b => b.onclick = () => { $("#skc-who").value = b.dataset.skcwho; });
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    const del = $("#modal-box [data-act=del]");
    if (del) del.onclick = () => confirmModal("이 점검 기록을 지울까요?", () => {
      const i = list().indexOf(c);
      D()[KEY] = list().filter(x => x !== c); SeMIS.save();
      toast("지웠습니다.", false, { label: "되돌리기", run: () => { const a = list(); a.splice(Math.min(i < 0 ? a.length : i, a.length), 0, c); D()[KEY] = a; SeMIS.save(); soft("all"); } });
      closeModal(); soft("all");
    });
    const save = async (more) => {
      read();
      const g = (k) => $("#skc-" + k).value;
      const date = g("date"), text = norm(g("text"));
      if (!isISO(date)) { toast("점검일을 입력하세요.", true); return; }
      if (!text) { toast("점검내용을 입력하세요.", true); $("#skc-text").focus(); return; }
      if (st.wait.p0 + st.wait.r1 + st.wait.r2) {
        $$("#modal-box .modal-actions .btn").forEach(b => { b.disabled = true; });
        toast("사진을 올리는 중입니다…");
        await Promise.all(st.jobs);
        $$("#modal-box .modal-actions .btn").forEach(b => { b.disabled = false; });
      }
      const stageRec = (k) => {
        const s = st.s[k], on = k === "r1" ? st.on1 : st.on2;
        if (!on) return null;
        const o = { st: s.st === "done" ? "done" : "prog", date: isISO(s.date) ? s.date : "", note: norm(s.note).slice(0, 200), photos: st.p[k].slice(0, MAXP) };
        return o.st === "done" || o.date || o.note || o.photos.length ? o : null;
      };
      const r1 = stageRec("r1"), r2 = r1 ? stageRec("r2") : null;
      const bad = [r1, r2].find(s => s && s.date && s.date < date);
      if (bad) { toast("조치일이 점검일보다 빠릅니다.", true); return; }
      const rec = { date, who: norm(g("who")).slice(0, 40), cat: g("cat") || "산업안전", kind: kindById(g("kind")) ? g("kind") : "", text: text.slice(0, 1000),
        photos: st.p.p0.slice(0, MAXP), r1, r2, at: new Date().toISOString(), by: me() };
      if (!Array.isArray(D()[KEY])) D()[KEY] = [];
      if (c) { Object.assign(c, rec); delete c.chk; } else D()[KEY].push(Object.assign({ id: uid() }, rec));
      SeMIS.save();
      yearF = date.slice(0, 4); monF = date.slice(5, 7);
      toast("저장했습니다.");
      if (more) { form("", { keep: { date, who: rec.who, cat: rec.cat } }); soft("all"); return; }
      closeModal(); soft("all");
    };
    $("#modal-box [data-act=ok]").onclick = () => save(false);
    const mo = $("#modal-box [data-act=more]"); if (mo) mo.onclick = () => save(true);
    if (opt.focus) { const n = $("#skc-" + opt.focus + "-note"); if (n) setTimeout(() => n.scrollIntoView && n.scrollIntoView({ block: "center" }), 30); }
    else if (!c) setTimeout(() => { const tx = $("#skc-text"); if (tx && tx.focus) tx.focus(); }, 30);
  }

  /* ── 월간 보고서(인쇄 대화상자에서 PDF 로 저장) — A4 가로: 요약 + 사진 포함 목록 ── */
  const stampNow = () => { const d = new Date(); return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const PRINT_CSS = `@page{size:A4 landscape;margin:10mm 11mm}*{box-sizing:border-box}
body{margin:0;font-family:"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif;color:#1d2a2f;font-size:9pt;line-height:1.35;-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1{font-size:16pt;margin:0 0 3px;letter-spacing:-.01em}h2{font-size:10.5pt;margin:12px 0 6px;padding-bottom:3px;border-bottom:1.5px solid #1d2a2f}
.rp-h{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2.5px solid #0f766e;padding-bottom:7px;margin-bottom:10px}.rp-h p{margin:0;color:#3f4f55;font-size:9.6pt}
.rp-meta{text-align:right;color:#56656b;font-size:8.2pt}
table{width:100%;border-collapse:collapse}th,td{border:1px solid #c3cecc;padding:3px 5px;text-align:center;vertical-align:middle}
th{background:#e7efec;font-weight:700;font-size:8.4pt}td.l{text-align:left}tfoot td{background:#f5f2e8;font-weight:700}
.sum td,.sum th{font-size:9pt;padding:4px 6px}.mono{font-variant-numeric:tabular-nums}
.list thead{display:table-header-group}.list tr{break-inside:avoid}.list td{font-size:8.4pt}
.ph{display:flex;flex-wrap:wrap;gap:2px;justify-content:center}.ph img{width:27mm;height:21mm;object-fit:cover;border:1px solid #c3cecc}
.ph.n2 img{width:20mm;height:16mm}.ph.n3 img,.ph.n4 img{width:15mm;height:12mm}
.st{font-weight:700}.st.done{color:#177245}.st.prog{color:#b45309}.nt{display:block;color:#3f4f55;font-size:7.8pt;margin-top:1px}.chk{color:#b42318;font-size:7.6pt}
.none{color:#8a979b;padding:10px 0}.foot{margin-top:8px;font-size:7.6pt;color:#7b898e;text-align:right}`;
  function periodOf(kind, y, m) {
    if (kind === "m") return { kind, ym: y + "-" + m, label: y + "년 " + Number(m) + "월", rows: list().filter(r => inYM(r, y + "-" + m)).sort(byDate) };
    return { kind: "y", y, label: y + "년", rows: list().filter(r => inY(r, y)).sort(byDate) };
  }
  function reportHTML(p, withPhotos) {
    const rs = p.rows, a = agg(rs);
    const ph = (ps) => (withPhotos && ps.length ? `<div class="ph n${Math.min(4, ps.length)}">${ps.map(x => `<img src="${esc(x.th || x.url)}" alt="">`).join("")}</div>` : (ps.length ? ps.length + "장" : ""));
    const stc = (r, k) => {
      const s = stageOf(r, k);
      if (!s) return k === "r1" ? '<span class="nt">조치 전</span>' : "";
      return `<span class="st ${s.st}">${ST[s.st].label}</span>${s.date ? ` <span class="mono">('${esc(s.date.slice(2).replace(/-/g, "."))})</span>` : ""}${s.note ? `<span class="nt">${esc(s.note)}</span>` : ""}${ph(s.photos)}`;
    };
    const ms = p.kind === "y" ? monthly(p.y) : null;
    const sumRow = (lb, x) => `<tr><td>${esc(lb)}</td><td class="mono">${x.n}</td><td class="mono">${x.done}</td><td class="mono">${x.prog}</td><td class="mono">${x.n ? pctTxt(x.rate) : ""}</td><td class="mono">${x.n ? pctTxt(x.inRate) : ""}</td><td class="mono">${x.avg == null ? "" : Math.round(x.avg * 10) / 10 + "일"}</td></tr>`;
    const by = me();
    return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(TITLE)} (${esc(p.label)})</title><style>${PRINT_CSS}</style></head><body>
      <header class="rp-h"><div><h1>${esc(TITLE)}</h1><p>${esc(p.label)} · 에어제타 인천화물팀 안전보안파트</p></div>
        <div class="rp-meta">${esc(SeMIS.APP_NAME || "H:drive")}${by ? " · 출력 " + esc(by) : ""}<br>${esc(stampNow())}</div></header>
      <table class="sum"><thead><tr><th>점검 월</th><th>안전점검 건수</th><th>조치 완료 건수</th><th>진행 건수</th><th>조치 완료율</th><th>당월 조치 완료율</th><th>평균 조치 기간</th></tr></thead>
        <tbody>${ms ? ms.filter(x => x.a.n).map(x => sumRow(x.m + "월", x.a)).join("") : sumRow(Number(p.ym.slice(5)) + "월", a)}</tbody>
        ${ms ? `<tfoot>${sumRow("합계", a)}</tfoot>` : ""}</table>
      <h2>점검 내역 (${rs.length}건)</h2>${rs.length ? `<table class="list"><thead><tr><th style="width:5%">번호</th><th style="width:8%">점검일</th><th style="width:7%">점검자</th><th style="width:7%">분류항목</th><th>점검내용</th><th style="width:${withPhotos ? 16 : 7}%">사진자료</th><th style="width:${withPhotos ? 17 : 13}%">1차</th><th style="width:${withPhotos ? 15 : 12}%">2차</th></tr></thead><tbody>
        ${rs.map((r, i) => `<tr><td class="mono">${i + 1}</td><td class="mono">${esc(dot4(r.date).slice(2))}</td><td>${esc(r.who || "")}</td><td>${esc(r.cat || "")}</td>
          <td class="l">${esc(norm(r.text))}${r.chk ? ' <span class="chk">(확인 필요)</span>' : ""}</td><td>${ph(photosOf(r.photos))}</td><td>${stc(r, "r1")}</td><td>${stc(r, "r2")}</td></tr>`).join("")}
        </tbody></table>` : '<p class="none">점검 내역 없음</p>'}
      <div class="foot">${esc(SeMIS.APP_NAME || "H:drive")} · ${esc(TITLE)}</div></body></html>`;
  }
  async function printDoc(html, label) {
    let fr = null;
    try {
      toast((label || "보고서") + " 준비 중…");
      const signed = window.SemisFileAuth && SemisFileAuth.signHtml ? await SemisFileAuth.signHtml(html) : html;
      fr = document.createElement("iframe");
      fr.style.cssText = "position:fixed;right:0;bottom:0;width:2px;height:2px;border:0;visibility:hidden";
      document.body.appendChild(fr);
      const doc = fr.contentWindow.document;
      doc.open(); doc.write(signed); doc.close();
      /* 사진이 다 받아질 때까지(최대 20초) 기다렸다가 인쇄 */
      const imgs = Array.from(doc.images || []);
      await Promise.race([Promise.all(imgs.map(im => (im.complete ? null : new Promise(r => { im.onload = im.onerror = r; })))), new Promise(r => setTimeout(r, 20000))]);
      setTimeout(() => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { /* 인쇄 대화상자를 못 여는 브라우저 */ } }, 200);
      setTimeout(() => { try { fr.remove(); } catch (e) { /* 이미 닫힘 */ } }, 120000);
    } catch (e) { toast("인쇄 대화상자를 열 수 없습니다.", true); if (fr) try { fr.remove(); } catch (x) { /* noop */ } }
  }
  function reportForm() {
    const ys = years().length ? years() : [todayISO().slice(0, 4)];
    const st = { kind: monF ? "m" : "y", y: yearF || ys[0], m: monF || todayISO().slice(5, 7), ph: true };
    openModal(`<h3>보고서</h3>
      <div class="seg" role="group" aria-label="기간 단위">${[["m", "월"], ["y", "연"]].map(([k, lb]) => `<button type="button" class="seg-btn" data-skck="${k}" aria-pressed="${k === st.kind}">${lb}</button>`).join("")}</div>
      <div class="form-grid" id="skc-pfs"></div>
      <label class="skc-chk"><input type="checkbox" id="skc-pph" checked> 사진 넣기</label>
      <p class="skc-pinfo" id="skc-pinfo" aria-live="polite"></p>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">닫기</button><button type="button" class="btn btn-primary" data-act="pdf">${icon("print", 16)}<span>PDF 보고서</span></button></div>`);
    const period = () => periodOf(st.kind, st.y, st.m);
    const info = () => {
      const p = period(), a = agg(p.rows);
      $("#skc-pinfo").textContent = p.label + " · " + (a.n ? a.n + "건 (완료 " + a.done + " · 진행 " + a.prog + ")" : "점검 내역 없음");
      $("#modal-box [data-act=pdf]").disabled = !a.n;
    };
    const paint = () => {
      $("#skc-pfs").innerHTML = `<div class="form-row"><label for="skc-py">연도</label><select id="skc-py">${ys.map(y => `<option value="${y}"${y === st.y ? " selected" : ""}>${y}년</option>`).join("")}</select></div>`
        + (st.kind === "m" ? `<div class="form-row"><label for="skc-pm">월</label><select id="skc-pm">${Array.from({ length: 12 }, (_, i) => pad(i + 1)).map(m => `<option value="${m}"${m === st.m ? " selected" : ""}>${Number(m)}월</option>`).join("")}</select></div>` : "");
      $("#skc-py").onchange = () => { st.y = $("#skc-py").value; info(); };
      const pm = $("#skc-pm"); if (pm) pm.onchange = () => { st.m = pm.value; info(); };
      $$("#modal-box [data-skck]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.skck === st.kind)));
      info();
    };
    $$("#modal-box [data-skck]").forEach(b => b.onclick = () => { st.kind = b.dataset.skck; paint(); });
    paint();
    $("#skc-pph").onchange = () => { st.ph = $("#skc-pph").checked; };
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    $("#modal-box [data-act=pdf]").onclick = () => { const p = period(); closeModal(); printDoc(reportHTML(p, st.ph), TITLE + " 보고서"); };
  }

  /* ── 엑셀 가져오기 — '안전점검 진행결과' 엑셀(시트마다 번호 · 점검일 · 점검자 · 분류항목 · 점검내용 · 사진자료 · 1차 · 2차 머리줄).
     월 시트(1월~12월)를 먼저 쓰고, 월 시트가 없는 달만 다른 시트(연간 원본)에서 가져온다. 사진은 칸 위 그림(그리기)과 칸 안 그림(richData) 모두.
     같은 칸에 같은 그림이 겹쳐 있으면 하나로 ── */
  const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const td = (u8) => new TextDecoder("utf-8").decode(u8);
  const xml = (u8) => new DOMParser().parseFromString(td(u8), "application/xml");
  const tags = (n, t) => Array.from(n.getElementsByTagNameNS("*", t));
  const tag1 = (n, t) => n.getElementsByTagNameNS("*", t)[0] || null;
  const num = (v) => { const n = Number(v); return isFinite(n) ? n : 0; };
  function joinPath(base, rel) {
    if (/^\//.test(rel)) return rel.slice(1);
    const a = base.split("/"); a.pop();
    rel.split("/").forEach(p => { if (p === "..") a.pop(); else if (p && p !== ".") a.push(p); });
    return a.join("/");
  }
  function relsOf(get, part) {
    const i = part.lastIndexOf("/"), e = get(part.slice(0, i) + "/_rels/" + part.slice(i + 1) + ".rels");
    const m = {};
    if (e) tags(xml(e.data), "Relationship").forEach(r => { m[r.getAttribute("Id")] = joinPath(part, r.getAttribute("Target") || ""); });
    return m;
  }
  const colIdx = (ref) => { const m = /^([A-Z]{1,3})(\d+)$/.exec(String(ref || "").toUpperCase()); if (!m) return null; let n = 0; for (const ch of m[1]) n = n * 26 + ch.charCodeAt(0) - 64; return [Number(m[2]) - 1, n - 1]; };
  const serialISO = (v) => { const n = Number(v); if (!isFinite(n) || n < 20000 || n > 80000) return ""; return new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 864e5).toISOString().slice(0, 10); };
  function dateCell(v) {
    if (typeof v === "number") return serialISO(v);
    const s = norm(v), m = /^(\d{4})[.\-/년\s]+(\d{1,2})[.\-/월\s]+(\d{1,2})/.exec(s);
    return m ? m[1] + "-" + pad(m[2]) + "-" + pad(m[3]) : "";
  }
  /* "개선완료 ('26.1.16)" · "안전교육 ('26.6.5)" · "… 현장 즉각시정조치 개선완료 ('26.7.15)" · "작업전/후 … 점검실시 ('26.10.21)" · "개선완료 ('26.)" */
  function parseResult(raw) {
    let s = norm(raw);
    if (!s) return null;
    let date = "";
    const m = /\(\s*['’‘]?\s*(\d{2}|\d{4})\s*\.\s*(?:(\d{1,2})\s*\.\s*(\d{1,2}))?\s*\.?\s*\)\s*$/.exec(s);
    if (m) {
      if (m[2] && m[3]) { const y = m[1].length === 2 ? 2000 + Number(m[1]) : Number(m[1]); date = y + "-" + pad(m[2]) + "-" + pad(m[3]); if (!isISO(date) || isNaN(Date.parse(date + "T00:00:00Z"))) date = ""; }
      s = norm(s.slice(0, m.index));
    }
    let st = "prog";
    if (/개선\s*완료|조치\s*완료|시정\s*완료|완료$/.test(s)) st = "done";
    else if (/^안전\s*교육/.test(s)) st = "done";
    const note = norm(s.replace(/\s*개선\s*완료\s*$/, ""));
    return { st, date, note: note === "개선완료" ? "" : note };
  }
  async function hashOf(u8) {
    try {
      const b = await crypto.subtle.digest("SHA-1", u8);
      return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, "0")).join("");
    } catch (e) {   // 해시를 못 쓰면 길이 + 앞뒤 일부
      let h = u8.length;
      for (let i = 0; i < Math.min(4096, u8.length); i++) h = (h * 31 + u8[i] + u8[u8.length - 1 - i]) >>> 0;
      return "f" + h + "_" + u8.length;
    }
  }
  /* 시트 하나 → 줄 목록 [{ row, date, who, cat, text, r1, r2, pic: { p0[], r1[], r2[] }(그림 경로) }] */
  function sheetRecs(get, sh, rich) {
    const grid = sh.rows;
    let hr = -1, col = {};
    for (let i = 0; i < Math.min(grid.length, 40) && hr < 0; i++) {
      const row = grid[i] || [];
      const at = (name) => row.findIndex(v => typeof v === "string" && norm(v).replace(/\s/g, "") === name);
      if (at("점검일") >= 0 && at("점검내용") >= 0) {
        hr = i;
        col = { no: at("번호"), date: at("점검일"), who: at("점검자"), cat: at("분류항목"), text: at("점검내용"), p0: at("사진자료"), r1: at("1차"), r2: at("2차"), r3: at("3차") };
      }
    }
    if (hr < 0 || !sh.path) return null;
    const doc = xml(get(sh.path).data);
    /* 칸 폭 · 줄 높이(그림 가운데가 어느 칸인지) */
    const fmt = tag1(doc, "sheetFormatPr");
    const defH = num(fmt && fmt.getAttribute("defaultRowHeight")) || 15;
    const defW = num(fmt && fmt.getAttribute("defaultColWidth")) || (num(fmt && fmt.getAttribute("baseColWidth")) || 8) + 0.71;
    const cw = {};
    tags(doc, "col").forEach(c => { const a = num(c.getAttribute("min")), b = Math.min(num(c.getAttribute("max")), 80); for (let i = a; i <= b; i++) cw[i - 1] = num(c.getAttribute("width")); });
    const rh = {}, vms = [];
    tags(doc, "row").forEach(r => { const n = num(r.getAttribute("r")) - 1; if (r.getAttribute("ht")) rh[n] = num(r.getAttribute("ht")); });
    tags(doc, "c").forEach(c => { const vm = c.getAttribute("vm"); if (vm) { const p = colIdx(c.getAttribute("r")); if (p) vms.push({ r: p[0], c: p[1], vm: Number(vm) }); } });
    const colEmu = (i) => Math.floor(((256 * (cw[i] != null ? cw[i] : defW) + Math.floor(128 / 7)) / 256) * 7) * 9525;
    const rowEmu = (i) => Math.round((rh[i] != null ? rh[i] : defH) * 12700);
    const colX = [0]; for (let i = 0; i < 80; i++) colX.push(colX[i] + colEmu(i));
    const rowY = [0]; for (let i = 0; i < grid.length + 400; i++) rowY.push(rowY[i] + rowEmu(i));
    const at = (arr, v) => { let i = 0; while (i < arr.length - 2 && arr[i + 1] <= v) i++; return i; };
    const pics = [];
    const srel = relsOf(get, sh.path);
    tags(doc, "drawing").forEach(dr => {
      const dp = srel[dr.getAttributeNS(NS_R, "id") || dr.getAttribute("r:id")];
      const de = dp && get(dp);
      if (!de) return;
      const drel = relsOf(get, dp);
      const ddoc = xml(de.data);
      Array.from(ddoc.documentElement.children).forEach(an => {
        const kind = an.localName;
        if (kind !== "twoCellAnchor" && kind !== "oneCellAnchor" && kind !== "absoluteAnchor") return;
        const blip = tag1(an, "blip");
        const img = blip && drel[blip.getAttributeNS(NS_R, "embed") || blip.getAttribute("r:embed")];
        if (!img || !get(img)) return;
        const pt = (n) => { const g = (k) => num((tag1(n, k) || {}).textContent); return [colX[Math.min(80, g("col"))] + g("colOff"), rowY[Math.min(rowY.length - 1, g("row"))] + g("rowOff")]; };
        const fr = tag1(an, "from"), to = tag1(an, "to"), ext = tag1(an, "ext"), pos = tag1(an, "pos");
        let x0, y0, x1, y1;
        if (fr) [x0, y0] = pt(fr); else if (pos) { x0 = num(pos.getAttribute("x")); y0 = num(pos.getAttribute("y")); } else return;
        if (to) [x1, y1] = pt(to); else { x1 = x0 + num(ext && ext.getAttribute("cx")); y1 = y0 + num(ext && ext.getAttribute("cy")); }
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        pics.push({ r: at(rowY, cy), x: cx, y: cy, img });
      });
    });
    vms.forEach(v => { const img = rich(v.vm); if (img && get(img)) pics.push({ r: v.r, x: colX[v.c] + 1, y: rowY[v.r], img, cell: v.c }); });
    /* 그림 → 가장 가까운 사진 칸(점검내용 칸으로 넘친 그림은 사진자료) */
    const slots = [["p0", col.p0], ["r1", col.r1], ["r2", col.r2 >= 0 ? col.r2 : -1], ["r2", col.r3]].filter(x => x[1] >= 0);
    const slotOf = (p) => {
      if (p.cell != null) { const s = slots.find(x => x[1] === p.cell); if (s) return s[0]; }
      let best = null, bd = Infinity;
      slots.forEach(([k, c]) => { const a = colX[c], b = colX[c + 1], d = p.x < a ? a - p.x : p.x > b ? p.x - b : 0; if (d < bd) { bd = d; best = k; } });
      return best;
    };
    const out = [];
    for (let i = hr + 1; i < grid.length; i++) {
      const row = grid[i] || [];
      const g = (k) => (col[k] >= 0 ? row[col[k]] : "");
      const date = dateCell(g("date")), text = norm(g("text"));
      if (!date && !text) continue;
      const pic = { p0: [], r1: [], r2: [] };
      pics.filter(p => p.r === i).sort((a, b) => (a.cell != null ? -1 : 0) - (b.cell != null ? -1 : 0) || a.x - b.x || a.y - b.y).forEach(p => { const k = slotOf(p); if (k) pic[k].push(p.img); });
      out.push({ sheet: sh.name, row: i + 1, date, who: norm(g("who")), cat: norm(g("cat")), text, r1: parseResult(g("r1")), r2: parseResult(g("r2")), pic });
    }
    return out;
  }
  /* 칸 안 그림(richData): 칸 vm → valueMetadata → futureMetadata rvb → rdrichvalue → richValueRel → 그림 경로 */
  function richResolver(get) {
    const me = get("xl/metadata.xml"), rv = get("xl/richData/rdrichvalue.xml"), rr = get("xl/richData/richValueRel.xml");
    if (!me || !rv || !rr) return () => "";
    const md = xml(me.data);
    const vmeta = (() => { const vmEl = tag1(md, "valueMetadata"); return vmEl ? tags(vmEl, "bk").map(bk => num((tag1(bk, "rc") || { getAttribute: () => 0 }).getAttribute("v"))) : []; })();
    const fut = tags(md, "rvb").map(x => num(x.getAttribute("i")));
    const rvs = tags(xml(rv.data), "rv").map(x => tags(x, "v").map(v => num(v.textContent)));
    const rids = tags(xml(rr.data), "rel").map(x => x.getAttributeNS(NS_R, "id") || x.getAttribute("r:id"));
    const rels = relsOf(get, "xl/richData/richValueRel.xml");
    return (vm) => {
      const bk = vmeta[vm - 1];
      const rvi = bk == null ? null : fut[bk];
      const rel = rvi == null || !rvs[rvi] ? null : rvs[rvi][0];
      return rel == null ? "" : rels[rids[rel]] || "";
    };
  }
  async function readBook(entries) {
    const get = (n) => entries.find(e => e.name === n) || null;
    const sheets = window.SemisDocRead.xlsxGrid(entries);
    const rich = richResolver(get);
    const parsed = sheets.map(sh => ({ sh, recs: sheetRecs(get, sh, rich) })).filter(x => x.recs && x.recs.length);
    if (!parsed.length) return { error: "form" };
    const monthSheet = (n) => /^\s*(\d{1,2})\s*월\s*$/.exec(n);
    const fromMonth = parsed.filter(x => monthSheet(x.sh.name));
    const covered = new Set();
    fromMonth.forEach(x => x.recs.forEach(r => { if (r.date) covered.add(r.date.slice(0, 7)); }));
    let recs = [];
    fromMonth.forEach(x => { recs = recs.concat(x.recs); });
    parsed.filter(x => !monthSheet(x.sh.name)).forEach(x => { recs = recs.concat(x.recs.filter(r => !r.date || !covered.has(r.date.slice(0, 7)))); });
    recs = recs.filter(r => isISO(r.date) && r.text);
    /* 같은 칸에 같은 그림이 겹친 것은 하나로(내용 해시) */
    const hashes = new Map();
    for (const r of recs) for (const k of ["p0", "r1", "r2"]) {
      const seen = new Set(), keep = [];
      for (const pth of r.pic[k]) {
        if (!hashes.has(pth)) hashes.set(pth, await hashOf(get(pth).data));
        const h = hashes.get(pth);
        if (!seen.has(h)) { seen.add(h); keep.push(pth); }
      }
      r.pic[k] = keep.slice(0, MAXP);
    }
    return { recs, sheets: parsed.map(x => x.sh.name), hashes };
  }
  /* 같은 점검 = 점검일 · 점검자 · 점검내용(띄어쓰기 무시)이 같은 몇 번째 줄 */
  const recKey = (date, who, text) => date + "|" + norm(who).replace(/\s/g, "") + "|" + norm(text).replace(/\s/g, "").slice(0, 160);
  function keysOf(rows, f) {
    const cnt = {};
    return rows.map(r => { const k = f(r); cnt[k] = (cnt[k] || 0) + 1; return k + "#" + cnt[k]; });
  }
  function toRec(x) {
    const st = (k) => {
      const s = x[k];
      if (!s && !x.pic[k].length) return null;
      return { st: s ? s.st : "prog", date: s ? s.date : "", note: s ? s.note : "", photos: [] };
    };
    const rec = { date: x.date, who: x.who, cat: x.cat || "산업안전", kind: "", text: x.text.slice(0, 1000), photos: [], r1: st("r1"), r2: null };
    if (rec.r1 || x.pic.r1.length) rec.r2 = st("r2");
    const why = [];
    ["r1", "r2"].forEach(k => {
      const s = rec[k];
      if (!s) return;
      if (s.date && s.date < x.date) { why.push((k === "r1" ? "1차" : "2차") + " 조치일 " + dot4(s.date) + " < 점검일"); s.date = ""; }
      else if (s.st === "done" && !s.date) why.push((k === "r1" ? "1차" : "2차") + " 완료일 없음");
    });
    if (why.length) { rec.chk = true; rec.why = why.join(" · "); }
    return rec;
  }
  function planImport(book) {
    const have = list().slice().sort(byDate);
    const hk = keysOf(have, r => recKey(r.date, r.who, r.text));
    const hmap = new Map(have.map((r, i) => [r.xk || hk[i], r]));
    have.forEach((r, i) => { if (!hmap.has(hk[i])) hmap.set(hk[i], r); });
    const fk = keysOf(book.recs, x => recKey(x.date, x.who, x.text));
    const items = book.recs.map((x, i) => {
      const rec = toRec(x), old = hmap.get(fk[i]);
      let state = "new";
      if (old) {
        const sig = (r) => JSON.stringify(["r1", "r2"].map(k => { const s = stageOf(r, k); return s ? [s.st, s.date, s.note] : null; }));
        state = sig(old) === sig(rec) || old.chk ? "same" : "upd";
      }
      return { key: fk[i], x, rec, old, state, ym: x.date.slice(0, 7), nPic: x.pic.p0.length + x.pic.r1.length + x.pic.r2.length };
    });
    const months = Array.from(new Set(items.map(it => it.ym))).sort();
    return { items, months, sheets: book.sheets, file: book.file || "" };
  }
  function importSummary(plan) {
    return plan.months.map(ym => {
      const its = plan.items.filter(it => it.ym === ym);
      const c = (s) => its.filter(it => it.state === s).length;
      return { ym, n: its.length, add: c("new"), upd: c("upd"), same: c("same"), pics: its.filter(it => it.state === "new").reduce((s, it) => s + it.nPic, 0), chk: its.filter(it => it.state === "new" && it.rec.chk).length };
    });
  }
  /* 실제 반영 — 사진을 올리고(같은 그림은 한 번) 기록을 넣는다. up(그림 바이트, 이름) → 사진 객체 */
  async function applyImport(plan, pick, get, up, onStep) {
    const chosen = plan.items.filter(it => pick.has(it.ym) && (it.state === "new" || (it.state === "upd" && pick.has("upd:" + it.key))));
    const jobs = [];
    chosen.forEach(it => ["p0", "r1", "r2"].forEach(k => { if (it.state === "new" || k !== "p0") it.x.pic[k].forEach(p => jobs.push(p)); }));
    const uniq = Array.from(new Set(jobs));
    const done = new Map();
    let n = 0, fail = 0, idx = 0;
    const worker = async () => {
      while (idx < uniq.length) {
        const p = uniq[idx++];
        try { done.set(p, await up(get(p).data, p)); }
        catch (e) { try { done.set(p, await up(get(p).data, p)); } catch (e2) { fail++; } }
        n++; if (onStep) onStep(n, uniq.length);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    const ph = (arr) => arr.map(p => done.get(p)).filter(Boolean).slice(0, MAXP);
    if (!Array.isArray(D()[KEY])) D()[KEY] = [];
    const stamp = new Date().toISOString(), by = me();
    const added = [], updated = [];
    chosen.forEach(it => {
      const rec = JSON.parse(JSON.stringify(it.rec));
      ["r1", "r2"].forEach(k => { if (rec[k]) rec[k].photos = ph(it.x.pic[k]); });
      if (it.state === "new") {
        rec.photos = ph(it.x.pic.p0);
        delete rec.why;
        const r = Object.assign({ id: uid() }, rec, { xk: it.key, at: stamp, by });
        D()[KEY].push(r); added.push(r.id);
      } else if (it.old) {
        const before = JSON.parse(JSON.stringify(it.old));
        ["r1", "r2"].forEach(k => { if (rec[k]) { if (!rec[k].photos.length) { const o = stageOf(it.old, k); if (o) rec[k].photos = o.photos; } it.old[k] = rec[k]; } });
        if (rec.chk) it.old.chk = true;
        it.old.xk = it.key; it.old.at = stamp; it.old.by = by;
        updated.push({ id: it.old.id, before });
      }
    });
    return { added, updated, photos: done.size, fail };
  }
  async function imgUpload(u8, path) {
    const ext = (/\.([a-z0-9]+)$/i.exec(path) || [, "png"])[1].toLowerCase();
    const type = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : "image/" + ext;
    const nm = String(path).split("/").pop() || "image." + ext;
    let f;
    try { f = new File([u8], nm, { type }); } catch (e) { f = new Blob([u8], { type }); f.name = nm; }
    return uploadPhoto(f, "safety_xlsx");
  }
  function importForm() {
    if (!SeMIS.canEdit()) return;
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = ".xlsx,.xlsm";
    inp.onchange = async () => {
      const file = (inp.files || [])[0];
      if (!file) return;
      if (!/\.xls[xm]$/i.test(file.name)) { toast(/\.xls$/i.test(file.name) ? "엑셀 97-2003(.xls)은 .xlsx 로 저장한 뒤 올리세요." : "엑셀(.xlsx) 파일을 고르세요.", true); return; }
      toast("엑셀을 읽는 중…");
      try {
        const entries = await SemisHwpx.unzip(await file.arrayBuffer());
        const book = await readBook(entries);
        if (book.error) { toast("안전점검 진행결과 양식(점검일 · 점검내용 머리줄)을 찾지 못했습니다.", true); return; }
        book.file = file.name;
        importModal(planImport(book), (n) => entries.find(e => e.name === n));
      } catch (e) { toast("엑셀 파일을 읽지 못했습니다.", true); }
    };
    inp.click();
  }
  function importModal(plan, get) {
    const sum = importSummary(plan);
    const upds = plan.items.filter(it => it.state === "upd");
    const chks = plan.items.filter(it => it.state === "new" && it.rec.chk);
    const ymL = (ym) => ym.slice(0, 4) + "년 " + Number(ym.slice(5)) + "월";
    openModal(`<h3>엑셀 가져오기</h3><div class="ur-imbody">
      <p class="ur-imf">${icon("doc", 16)}<span>${esc(plan.file)}${plan.sheets.length ? " · 시트 " + esc(plan.sheets.join(", ")) : ""}</span></p>
      <ul class="ur-iml">${sum.map(s => `<li><label class="ur-imc"><input type="checkbox" data-skcim="${esc(s.ym)}"${s.add ? " checked" : ""}${s.add || s.upd ? "" : " disabled"}><b>${esc(ymL(s.ym))}</b>
          ${s.add ? `<span class="badge badge-green">새로 ${s.add}건</span>` : ""}${s.upd ? `<span class="badge badge-amber">조치 바뀜 ${s.upd}건</span>` : ""}${s.same ? `<span class="badge badge-gray">이미 있음 ${s.same}건</span>` : ""}</label>
          ${s.add ? `<p class="ur-ims">사진 ${s.pics}장${s.chk ? " · 확인 필요 " + s.chk + "건" : ""}</p>` : ""}</li>`).join("")}</ul>
      ${upds.length ? `<details class="ur-imx" open><summary>조치 결과가 바뀐 기록 ${upds.length}건 — 고르면 파일 내용으로 바꿈</summary><ul class="skc-iml">${upds.map(it => `<li><label><input type="checkbox" data-skcup="${esc(it.key)}"> ${esc(dot4(it.x.date))} ${esc(it.x.who)} · ${esc(clip(it.x.text, 40))}</label></li>`).join("")}</ul></details>` : ""}
      ${chks.length ? `<details class="ur-imx"><summary>확인 필요 ${chks.length}건 — 날짜를 비우고 가져옴</summary><ul class="skc-iml">${chks.map(it => `<li>${esc(dot4(it.x.date))} ${esc(it.x.who)} · ${esc(clip(it.x.text, 34))} — ${esc(it.rec.why || "")}</li>`).join("")}</ul></details>` : ""}
      <div class="skc-prog" id="skc-prog" hidden><div class="skc-prog-t" id="skc-prog-t" role="status"></div><div class="skc-prog-b"><i id="skc-prog-i"></i></div></div>
      </div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" id="skc-imcancel">취소</button><button type="button" class="btn btn-primary" id="skc-imok">가져오기</button></div>`, { wide: true, sticky: true });
    const okb = $("#skc-imok");
    const picked = () => {
      const s = new Set($$("[data-skcim]").filter(b => b.checked).map(b => b.dataset.skcim));
      $$("[data-skcup]").filter(b => b.checked).forEach(b => { s.add("upd:" + b.dataset.skcup); const it = plan.items.find(x => x.key === b.dataset.skcup); if (it) s.add(it.ym); });
      return s;
    };
    const count = () => { const s = picked(); return plan.items.filter(it => s.has(it.ym) && (it.state === "new" || (it.state === "upd" && s.has("upd:" + it.key)))).length; };
    const paint = () => { const n = count(); okb.disabled = !n; okb.textContent = n ? n + "건 가져오기" : "가져오기"; };
    $$("[data-skcim], [data-skcup]").forEach(b => { b.onchange = paint; });
    paint();
    let running = false;
    $("#skc-imcancel").onclick = () => { if (!running) closeModal(); };
    okb.onclick = async () => {
      const pick = picked();
      if (!count() || running) return;
      running = true; okb.disabled = true; $("#skc-imcancel").disabled = true;
      $$("[data-skcim], [data-skcup]").forEach(b => { b.disabled = true; });
      const pg = $("#skc-prog"), pt = $("#skc-prog-t"), pi = $("#skc-prog-i");
      pg.hidden = false; pt.textContent = "사진 올리는 중…";
      try {
        const res = await applyImport(plan, pick, get, imgUpload, (n, t) => { pt.textContent = "사진 올리는 중 " + n + " / " + t; pi.style.width = (n / Math.max(1, t) * 100).toFixed(1) + "%"; });
        SeMIS.save();
        closeModal();
        const last = plan.items.filter(it => pick.has(it.ym)).map(it => it.ym).sort().pop();
        if (last) { yearF = last.slice(0, 4); monF = last.slice(5, 7); stF = ""; kindF = ""; q = ""; }
        const msg = "가져왔습니다 — 새로 " + res.added.length + "건" + (res.updated.length ? " · 조치 바뀜 " + res.updated.length + "건" : "") + " · 사진 " + res.photos + "장" + (res.fail ? " (못 올린 사진 " + res.fail + "장)" : "");
        toast(msg, !!res.fail, { label: "되돌리기", run: () => undoImport(res) });
        soft("all");
      } catch (e) {
        running = false; okb.disabled = false; $("#skc-imcancel").disabled = false;
        pt.textContent = "가져오지 못했습니다. 다시 시도하세요.";
      }
    };
  }
  function undoImport(res) {
    const add = new Set(res.added);
    D()[KEY] = list().filter(r => !add.has(r.id));
    res.updated.forEach(u => { const r = list().find(x => x.id === u.id); if (r) { Object.keys(r).forEach(k => { delete r[k]; }); Object.assign(r, u.before); } });
    SeMIS.save(); toast("가져오기를 되돌렸습니다."); soft("all");
  }

  /* ── 화면 ── */
  function stats() {
    const y = yearF || todayISO().slice(0, 4);
    const yr = agg(list().filter(r => inY(r, y))), prev = agg(list().filter(r => inY(r, String(+y - 1))));
    const mo = agg(list().filter(r => inYM(r, todayISO().slice(0, 7))));
    const open = list().filter(r => !isDone(r)).length;
    return { y, yr, prev, mo, open };
  }
  function wire(root) {
    $$("[data-skr]", root).forEach(el => el.onclick = (e) => { if (e.target.closest("[data-skcimg]")) return; view(el.dataset.skr); });
    $$("[data-skcimg]", root).forEach(b => b.onclick = (e) => { e.stopPropagation(); const [a, k, i] = b.dataset.skcimg.split("|"); openCompare(a, k, i); });
    $$("[data-skcy]", root).forEach(b => b.onclick = () => { yearF = b.dataset.skcy; monF = null; kindF = ""; ensureState(); soft("all"); });
    $$("[data-skcm]", root).forEach(b => b.onclick = () => { monF = b.dataset.skcm; soft("list"); });
    $$("[data-skcs]", root).forEach(b => b.onclick = () => { stF = b.dataset.skcs; soft("list"); });
    $$("[data-skckind]", root).forEach(b => b.onclick = () => {
      kindF = kindF === b.dataset.skckind ? "" : b.dataset.skckind;
      if (kindF) monF = "";
      soft("dash");
      if (kindF && b.closest("#skc-dash")) { const l = document.getElementById("skc-listcard"); if (l && l.scrollIntoView) l.scrollIntoView({ block: "start", behavior: "smooth" }); }
    });
    const qi = $("#skc-q", root);
    if (qi) qi.oninput = () => {
      const v = ui.searchValue(qi.value);
      if (v === q) return;
      q = v;
      const host = qi.closest(".card");
      if (host) { ui.repaintKeep(host, tableHTML(), qi); wire(host); }
    };
    if (window.SemisSecDash && SemisSecDash.wireCharts) { const d = $("#skc-dash", root); if (d) SemisSecDash.wireCharts(d); }
  }
  function statsHTML() {
    const s = stats();
    return ui.stats([
      { label: s.y + "년 점검", value: s.yr.n + "건", sub: s.prev.n ? (+s.y - 1) + "년 " + s.prev.n + "건" : "이번 달 " + s.mo.n + "건" },
      { label: "조치 완료율", value: pctTxt(s.yr.rate), sub: "완료 " + s.yr.done + " · 진행 " + s.yr.prog, tone: s.yr.rate != null && s.yr.rate < 90 ? "warn" : "" },
      { label: "진행 중", value: s.open + "건", sub: s.yr.chk ? "확인 필요 " + s.yr.chk + "건" : "전체 기간", tone: s.open ? "warn" : "ok" },
      { label: "평균 조치 기간", value: s.yr.avg == null ? "-" : Math.round(s.yr.avg * 10) / 10 + "일", sub: s.yr.dayN ? "점검일 → 완료일 · " + s.yr.dayN + "건" : "" }
    ]);
  }
  const listCardHTML = () => `<section class="card" id="skc-listcard"><h2 class="card-title"><span class="ct-t">점검 내역</span><span class="dc-meta">${esc(scopeLabel())}</span></h2>${tableHTML()}</section>`;
  /* 화면 안에서 고르기 · 저장 — 바뀐 부분만 바꿔 끼운다(화면 전체를 다시 그리면 비운 순간 스크롤이 맨 위로 감).
     list = 점검 내역만 · dash = 월별 현황 + 내역 · all = 지표까지. 이 화면이 아니면 평소처럼 다시 그림 */
  function soft(part) {
    const root = document.getElementById("view");
    if (!root || !root.querySelector("#skc-listcard") || SeMIS.currentRoute() !== MOD) { SeMIS.renderView(); return; }
    ensureState();
    const swap = (sel, html) => { const el = root.querySelector(sel); if (!el) return; const t = document.createElement("div"); t.innerHTML = html; if (t.firstElementChild) el.replaceWith(t.firstElementChild); };
    if (part !== "list" && part !== "dash") swap(".stat-row", statsHTML());
    if (part !== "list") swap("#skc-dash", dashHTML());
    swap("#skc-listcard", listCardHTML());
    wire(root);
    if (part === "all" && SeMIS.renderNav) SeMIS.renderNav();   // 메뉴 배지(진행 중)
  }
  function render(root) {
    ensureState();
    const canW = SeMIS.canEdit();
    root.innerHTML = ui.head({ title: TITLE, actions: (canW ? `<button type="button" class="btn btn-primary btn-sm" id="skc-add">${icon("plus", 16)}<span>점검 등록</span></button>` : "")
        + `<button type="button" class="btn btn-ghost btn-sm" id="skc-rep">${icon("doc", 16)}<span>보고서</span></button>`
        + (canW ? `<button type="button" class="btn btn-ghost btn-sm ph-rare" id="skc-imp">${icon("up", 16)}<span>엑셀 가져오기</span></button>` : "") })
      + statsHTML() + dashHTML() + listCardHTML();
    const ad = $("#skc-add", root); if (ad) ad.onclick = () => form("");
    $("#skc-rep", root).onclick = reportForm;
    const im = $("#skc-imp", root); if (im) im.onclick = importForm;
    wire(root);
    markSeen();
  }
  /* 홈 '오늘' 줄 — 마지막으로 이 화면을 본 뒤 남이 등록한 최근 지적(점검일 14일 안) · 진행 중 · 최근 7일 */
  function markSeen() { if (SeMIS.setNavPref) SeMIS.setNavPref({ skcSeen: new Date().toISOString() }); }
  function todayData() {
    const t = todayISO(), d14 = addDays(t, -13), d7 = addDays(t, -6);
    const pref = SeMIS.navPrefs ? SeMIS.navPrefs() : {};
    const seen = typeof pref.skcSeen === "string" ? pref.skcSeen : new Date((dayNo(d7) - 0) * 864e5).toISOString();
    const mine = me();
    const rs = list();
    const fresh = rs.filter(r => isISO(r.date) && r.date >= d14 && String(r.at || "") > seen && (!mine || r.by !== mine)).length;
    return { fresh, open: rs.filter(r => !isDone(r)).length, week: rs.filter(r => isISO(r.date) && r.date >= d7 && r.date <= t).length };
  }
  const todaySub = (d) => (d.fresh ? "<em>새 지적 " + d.fresh + "</em> · " : "") + "진행 " + d.open + (d.week ? " · 최근 7일 " + d.week : "");

  SeMIS.registerModule(MOD, { title: TITLE, navBadge() { return list().filter(r => !isDone(r)).length || ""; }, render });
  if (window.SemisSearch) SemisSearch.register({
    id: MOD, group: TITLE, ico: "hardhat", module: MOD,
    items: () => list().map(r => ({ title: clip(r.text, 60) || TITLE, sub: [dot4(r.date), r.who, ST[final(r).st].label].filter(Boolean).join(" · "),
      text: [r.text, r.who, r.cat, (stageOf(r, "r1") || {}).note, (stageOf(r, "r2") || {}).note], route: MOD,
      pick: () => { q = ""; stF = ""; kindF = ""; yearF = String(r.date || "").slice(0, 4); monF = String(r.date || "").slice(5, 7); }, focus: SeMIS.seekSel("data-skr", r.id) }))
  });
  /* 안전 관리 허브 홈 — 이번 달 · 진행 중 */
  if (window.SemisHub && SemisHub.registerCard) SemisHub.registerCard("hub-saf", {
    id: "safe-open", title: "안전점검 진행 중",
    ok: () => { const mn = SeMIS.menuOfRoute && SeMIS.menuOfRoute(MOD); return !!mn && SeMIS.navVisible(mn); },
    go: { label: "전체 보기", route: MOD },
    html() {
      const rs = list().filter(r => !isDone(r)).sort(byDate).reverse().slice(0, 6);
      if (!rs.length) return '<div class="empty">진행 중인 지적 사항이 없습니다.</div>';
      return `<div class="hh-list">${rs.map(r => `<button type="button" class="hh-row" data-hh-sc="${esc(r.id)}">
          <span class="hh-d mono">${esc(dot(r.date))}</span><span class="hh-k">${ui.chip("진행중", "amber")}</span>
          <span class="hh-x"><span>${esc(clip(r.text, 60))}</span></span><span class="hh-m">${esc(r.who || "")}</span></button>`).join("")}</div>`;
    },
    mount(box) {
      $$("[data-hh-sc]", box).forEach(b => b.onclick = () => {
        const r = list().find(x => x.id === b.dataset.hhSc);
        if (r) { q = ""; stF = ""; kindF = ""; yearF = r.date.slice(0, 4); monF = r.date.slice(5, 7); }
        SeMIS.seek({ route: MOD, sel: SeMIS.seekSel("data-skr", b.dataset.hhSc) });
        SeMIS.navigate(MOD);
      });
    }
  });
  window.SemisDeep = window.SemisDeep || {};
  window.SemisDeep[MOD] = () => { stF = ""; kindF = ""; q = ""; yearF = null; monF = null; };
  window.SemisSafeCheck = {
    KINDS, CATS, MAXP, autoKind, kindOf, stageOf, final, isDone, doneDate, leadDays, agg, monthly, parseResult, recKey,
    readBook, planImport, importSummary, applyImport, importModal, toRec, reportHTML, period: periodOf, stats, uploadPhoto, form, view, openCompare, closeCompare: cmpClose, todayData, todaySub,
    setToday(t) { fixedToday = isISO(t) ? t : ""; },
    setState(o) { o = o || {}; if (o.yearF !== undefined) yearF = o.yearF; if (o.monF !== undefined) monF = o.monF; if (o.stF !== undefined) stF = o.stF; if (o.kindF !== undefined) kindF = o.kindF; if (o.q !== undefined) q = o.q; },
    get state() { return { yearF, monF, stF, kindF, q }; }
  };
})();
