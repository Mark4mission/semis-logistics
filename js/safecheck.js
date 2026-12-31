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
  /* 월별 누적 막대 — 아래부터 당월 완료 · 다음 달 이후 완료 · 완료일 미기재 · 진행 중 (청록 · 파랑 · 호박 = dataviz 검증기 통과 조합, 회색 = 날짜 모름) */
  const PARTS = [{ k: "inMonth", name: "당월 완료", color: "#0d9488" }, { k: "late", name: "다음 달 이후 완료", color: "#2b59c3" },
    { k: "nod", name: "완료일 미기재", color: "#7b8a90" }, { k: "prog", name: "진행 중", color: "#d97706" }];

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
    const o = { n: rows.length, done: 0, prog: 0, inMonth: 0, late: 0, nod: 0, days: 0, dayN: 0, chk: 0, rate: null, inRate: null, avg: null };
    rows.forEach(r => {
      if (r.chk) o.chk++;
      if (!isDone(r)) { o.prog++; return; }
      o.done++;
      const d = doneDate(r);
      if (isISO(d) && isISO(r.date) && d.slice(0, 7) === r.date.slice(0, 7) && d >= r.date) o.inMonth++;
      const n = leadDays(r);
      if (n != null) { o.days += n; o.dayN++; if (d.slice(0, 7) !== r.date.slice(0, 7)) o.late++; } else o.nod++;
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
  const barPct = (v, mx) => (v / Math.max(1, mx) * 100).toFixed(1);
  /* 월별 점검 · 조치 결과 — 막대 하나가 그 달 점검 건수, 칸은 조치 결과. 지난해 자료가 있으면 왼쪽에 같은 달 건수를 회색 막대로. 막대를 누르면 그 달 내역 */
  function trendHTML(ms, prev) {
    const mx = Math.max(1, ...ms.map(x => x.a.n), ...(prev || []).map(x => x.a.n));
    const py = String(+yearF - 1), used = PARTS.filter(p => p.k !== "nod" || ms.some(x => x.a.nod));
    const cols = ms.map((x, i) => {
      const a = x.a, p = prev ? prev[i].a.n : 0;
      const tt = x.m + "월 점검 " + a.n + "건" + (a.n ? " — " + used.filter(k => a[k.k]).map(k => k.name + " " + a[k.k]).join(" · ") + " · 완료율 " + pctTxt(a.rate) : "") + (prev ? " · " + py + "년 " + p + "건" : "");
      const inner = (prev ? `<span class="skc-tr-py" style="height:${barPct(p, mx)}%"></span>` : "")
        + `<span class="skc-tr-bar" style="height:${barPct(a.n, mx)}%">${a.n ? `<b class="skc-tr-v mono">${a.n}</b>` : ""}${used.filter(k => a[k.k]).map(k => `<i style="flex:${a[k.k]};--c:${k.color}"></i>`).join("")}</span>`;
      return a.n ? `<button type="button" class="skc-tr-col" data-skctm="${pad(x.m)}" data-tt="${esc(tt)}" aria-label="${esc(tt)}">${inner}</button>`
        : `<div class="skc-tr-col" role="img" aria-label="${esc(x.fut ? x.m + "월 -" : tt)}"${x.fut && !p ? "" : ` data-tt="${esc(x.fut ? x.m + "월 · " + py + "년 " + p + "건" : tt)}"`}>${inner}</div>`;
    }).join("");
    let foot = "";
    if (prev) {
      const last = ms.filter(x => !x.fut).length, sum = (arr) => arr.slice(0, last).reduce((n, x) => n + x.a.n, 0);
      const c = sum(ms), p = sum(prev), chg = p ? Math.round((c - p) / p * 1000) / 10 : null;
      foot = `<p class="sd-foot skc-yoy">${yearF}년 1~${last}월 <b class="mono">${c}</b>건 · ${py}년 같은 기간 <b class="mono">${p}</b>건${chg == null ? "" : ` (${chg > 0 ? "+" : ""}${chg}%)`}</p>`;
    }
    return `<div class="sd-pane"><div class="sd-ph"><b>월별 점검 · 조치 결과</b><div class="sd-legend skc-lg">${used.map(k => `<span><i style="--c:${k.color}"></i>${k.name}</span>`).join("")}${prev ? `<span><i class="py"></i>${py}년 같은 달</span>` : ""}</div></div>
      <div class="skc-tr${prev ? " has-py" : ""}" role="group" aria-label="${yearF}년 월별 점검 건수와 조치 결과"><div class="skc-tr-plot">${cols}</div>
        <div class="skc-tr-x" aria-hidden="true">${ms.map(x => `<span${x.fut ? ' class="is-fut"' : ""}>${x.m}<i class="skc-mu">월</i></span>`).join("")}</div></div>${foot}</div>`;
  }
  /* 조치 기간 — 점검일에서 완료일까지 며칠 걸렸나(순서 있는 구간 막대) · 7일 이내 비율 · 가장 오래 걸린 건 */
  function leadHTML(rows) {
    const ds = rows.map(r => ({ r, n: leadDays(r) })).filter(x => x.n != null), n = ds.length;
    const head = `<div class="sd-ph"><b>조치 기간</b><span class="dc-meta">점검일 → 완료일 · ${n}건</span></div>`;
    if (!n) return `<div class="sd-pane">${head}${ui.empty("완료일이 있는 기록이 없습니다.")}</div>`;
    const bins = LEAD.map(([a, b, lb]) => ({ lb, v: ds.filter(x => x.n >= a && x.n <= b).length }));
    const mx = Math.max(...bins.map(x => x.v)), top = ds.reduce((a, x) => (x.n > a.n ? x : a));
    const wk = pct(ds.filter(x => x.n <= 7).length, n);
    return `<div class="sd-pane">${head}
      <div class="skc-ld" role="img" aria-label="${esc("조치 기간 " + bins.map(x => x.lb + " " + x.v + "건").join(", "))}">
        <div class="skc-ld-plot">${bins.map(x => `<div class="skc-ld-col" data-tt="${esc(x.lb + " " + x.v + "건 · " + pctTxt(pct(x.v, n)))}"><span class="skc-ld-bar" style="height:${barPct(x.v, mx)}%"><b class="skc-tr-v mono">${x.v}</b></span></div>`).join("")}</div>
        <div class="skc-ld-x">${bins.map(x => `<span>${x.lb}<small class="mono">${pctTxt(pct(x.v, n))}</small></span>`).join("")}</div></div>
      <p class="sd-foot">7일 이내 완료 <b class="mono">${pctTxt(wk)}</b>${top.n > 7 ? ` · 최장 <button type="button" class="skc-mxb" data-skcopen="${esc(top.r.id)}">${top.n}일 (${esc(dot(top.r.date))} 점검)</button>` : ""}</p></div>`;
  }
  /* 위험 유형 × 월 — 칸이 진할수록 많음(숫자 함께). 유형 이름 = 그 유형 한 해 내역, 칸 = 그 유형 그 달 내역 */
  function heatHTML(rows, ms) {
    const n = rows.length;
    const ks = KINDS.map(k => { const rs = rows.filter(r => kindOf(r) === k.id); return { id: k.id, label: k.label, a: agg(rs), ms: ms.map(x => agg(rs.filter(r => inYM(r, x.ym)))) }; })
      .filter(k => k.a.n).sort((a, b) => (a.id === "etc") - (b.id === "etc") || b.a.n - a.a.n);
    const mx = Math.max(1, ...ks.map(k => Math.max(...k.ms.map(a => a.n)))), top = Math.max(1, ...ks.map(k => k.a.n));
    const lv = (v) => Math.max(1, Math.ceil(v / mx * 5));
    return `<div class="sd-grid-b"><div class="sd-ph"><b>위험 유형 · 월별 분포</b><span class="dc-meta">점검내용 기준 자동 분류</span></div>
      <div class="table-wrap skc-ht-wrap"><table class="tbl tbl-keep skc-ht" data-no-stack>
      <thead><tr><th scope="col"><span class="sr-only">위험 유형</span></th>${ms.map(x => `<th scope="col" class="mono">${x.m}<i class="skc-mu">월</i></th>`).join("")}<th scope="col" class="skc-ht-t">합계</th></tr></thead>
      <tbody>${ks.map(k => `<tr${kindF === k.id ? ' class="is-on"' : ""}><th scope="row"><button type="button" class="skc-hk${kindF === k.id ? " on" : ""}" data-skckind="${k.id}" aria-pressed="${kindF === k.id}">${esc(k.label)}</button></th>${ms.map((x, i) => {
          const a = k.ms[i], mm = pad(x.m), on = kindF === k.id && monF === mm;
          return a.n ? `<td><button type="button" tabindex="-1" class="skc-hc l${lv(a.n)}${on ? " on" : ""}" data-skccell="${k.id}|${mm}" aria-pressed="${on}" aria-label="${esc(k.label + " " + x.m + "월 " + a.n + "건")}" data-tt="${esc(k.label + " · " + x.m + "월 " + a.n + "건" + (a.prog ? " · 진행 중 " + a.prog + "건" : ""))}">${a.n}</button></td>`
            : `<td><span class="skc-hc${x.fut ? " fut" : ""}"></span></td>`;
        }).join("")}<td class="skc-ht-t" data-tt="${esc(k.label + " " + k.a.n + "건 · " + pctTxt(pct(k.a.n, n)) + (k.a.avg == null ? "" : " · 평균 조치 " + Math.round(k.a.avg * 10) / 10 + "일"))}"><span class="skc-tb"><span class="skc-tk"><i style="width:${barPct(k.a.n, top)}%"></i></span><b class="mono">${k.a.n}</b><small class="mono">${pctTxt(pct(k.a.n, n))}</small></span></td></tr>`).join("")}</tbody></table></div></div>`;
  }
  function monthTableHTML(ms, tot) {
    const cell = (x, f) => `<td class="mono${x && x.fut ? " skc-fut" : ""}">${x && x.fut ? "" : f(x ? x.a : tot)}</td>`;
    const row = (lb, f) => `<tr><th scope="row">${lb}</th>${ms.map(x => cell(x, f)).join("")}${cell(null, f)}</tr>`;
    return `<div class="table-wrap skc-mt-wrap"><table class="tbl tbl-keep skc-mt" data-no-stack>
      <thead><tr><th></th>${ms.map(x => `<th class="mono">${x.m}월</th>`).join("")}<th>합계</th></tr></thead>
      <tbody>${row("점검", a => a.n)}${row("조치 완료", a => a.done)}${row("진행", a => a.prog || (a.n ? 0 : ""))}
        ${row("조치 완료율", a => (a.n ? pctTxt(a.rate) : ""))}${row("당월 완료율", a => (a.n ? pctTxt(a.inRate) : ""))}${row("평균 조치 기간", a => (a.avg == null ? "" : Math.round(a.avg * 10) / 10 + "일"))}</tbody></table></div>`;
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
      ${yr.length ? `<div class="sd-grid">${trendHTML(ms, hasPrev ? prev : null)}${leadHTML(yr)}</div>${heatHTML(yr, ms)}${monthTableHTML(ms, agg(yr))}` : ui.empty(yearF + "년 점검 기록이 없습니다.")}
    </section>`;
  }

  /* ── 목록 ── */
  const thumbs = (r, k, ps) => (ps.length ? `<span class="skc-th">${ps.map((p, i) => `<button type="button" class="skc-tn" data-skcimg="${esc(r.id)}|${k}|${i}" data-hint="사진 · 조치 나란히 보기"><img src="${esc(p.th || p.url)}" alt=""${monF ? "" : ' loading="lazy"'}></button>`).join("")}</span>` : "");
  function stageCell(r, k) {
    const s = stageOf(r, k);
    if (!s) return k === "r1" ? '<span class="cell-sub">조치 전</span>' : '<span class="cell-sub">-</span>';
    /* 사진을 먼저 — 지적 사진 칸과 같은 높이에서 시작해 한 줄로 맞춰 보이게, 상태 · 날짜 · 설명은 그 아래 */
    return `<div class="skc-stc${s.photos.length ? " has-ph" : ""}">${thumbs(r, k, s.photos)}<div class="skc-st">${ui.chip(ST[s.st].label, ST[s.st].tone)}${s.date ? `<span class="mono">${esc(dot(s.date))}</span>` : ""}</div>
      ${s.note ? `<div class="cell-sub skc-note">${esc(s.note)}</div>` : ""}</div>`;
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
  /* 점검 한 번(같은 점검일) 머리 줄 — 점검자 · 건수 · 개선 진행 막대 · 올린 원본 엑셀(올린 순서) */
  function groupSrc(rows) {
    const seen = new Set(), out = [];
    rows.forEach(r => srcOf(r).forEach(f => { const k = f.h || f.url; if (!seen.has(k)) { seen.add(k); out.push(f); } }));
    return out.sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")));
  }
  /* ── 다른 화면에 실린 곳 — 일정관리(그 점검일 · 개선 완료일에 자동 표시) · 주간업무보고(점검 주 · 완료 주가 '전주 실시'인 보고 = 그다음 주 수요일 보고) ── */
  const modOk = (m) => { const mn = SeMIS.menuForModule && SeMIS.menuForModule(m); return !!(mn && SeMIS.navVisible && SeMIS.navVisible(mn) && SeMIS.hasModule && SeMIS.hasModule(m)); };
  const W = () => window.SemisWeekly;
  let wkMemo = {};
  /* 보고 주 w(일요일)의 전주 칸에 안전점검 항목이 실렸나 — { inc, out } · 모르면 null */
  function wkState(w) {
    if (Object.prototype.hasOwnProperty.call(wkMemo, w)) return wkMemo[w];
    let v = null;
    try {
      const rep = W().report(w);
      const it = rep.prev.items.find(x => x.auto && x.base && x.base.safe);
      v = it ? { inc: !!it.inc, out: it.out || "" } : null;
    } catch (e) { v = null; }
    return (wkMemo[w] = v);
  }
  /* 이 점검일 묶음이 실리는 보고 주 — 지적은 점검 주, 개선 완료는 완료 주(각각 다음 주 보고서의 '전주 실시') */
  function wkLinks(date, rows) {
    if (!W() || !W().weekOf || !W().report || !modOk("weekly")) return [];
    const out = [], seen = new Set();
    const push = (iso, what) => {
      const w = addDays(W().weekOf(iso), 7);
      if (seen.has(w)) { const o = out.find(x => x.w === w); if (o.what.indexOf(what) < 0) o.what.push(what); return; }
      seen.add(w); out.push({ w, what: [what] });
    };
    push(date, "지적");
    rows.map(doneDate).filter(isISO).sort().forEach(d => push(d, "개선 완료"));
    /* 지금 쓰는 보고(이번 주가 전주인 보고)까지는 실린 상태를 보이고, 그 뒤 보고만 '예정' */
    const tw = W().nowWeek ? W().nowWeek() : W().weekOf(todayISO());
    return out.map(x => Object.assign(x, { fut: x.w > tw, st: x.w > tw ? null : wkState(x.w) }));
  }
  function linksHTML(date, rows) {
    const cal = modOk("schedule") && window.SemisCalendar ? `<button type="button" class="skc-lk" data-skccal="${esc(date)}" data-hint="일정관리 ${esc(dot(date))}에 '[안전점검] 지적 ${rows.length}건'으로 자동 표시됩니다 — 눌러 열기">${icon("calendar", 14)}<span>일정</span></button>` : "";
    const wks = wkLinks(date, rows).map(x => {
      const due = W().dueOf ? W().dueOf(x.w) : x.w;
      const lb = "주간보고 " + dot(due) + " 보고";
      const st = x.fut ? { c: "is-fut", t: "예정", h: "그 보고서의 '전주 실시'에 자동으로 실립니다" }
        : x.st && x.st.inc ? { c: "is-ok", t: "반영", h: "보고서에 실렸습니다" }
        : { c: "is-off", t: "빠짐", h: x.st && x.st.out ? "보고서에 넣지 않음 — " + x.st.out + " (주간업무보고 아래 목록에서 넣을 수 있음)" : "보고서에서 찾지 못했습니다" };
      return `<button type="button" class="skc-lk ${st.c}" data-skcwk="${esc(x.w)}" data-hint="${esc("주간업무보고 " + dot(due) + " 보고 · " + x.what.join(" · ") + " — " + st.h)}">${icon("doc", 14)}<span>${esc(lb)}</span><b>${esc(st.t)}</b></button>`;
    }).join("");
    return cal || wks ? `<span class="skc-glk">${cal}${wks}</span>` : "";
  }
  const srcLabel = (f, i, n) => (i === 0 ? "점검 결과" : "개선 결과" + (n > 2 ? " " + i : "")) + (f.at ? " · " + dot(String(f.at).slice(0, 10)) : "");
  function groupHTML(date, rows) {
    const n = rows.length, d = rows.filter(isDone).length, w = Array.from(new Set(rows.map(r => norm(r.who)).filter(Boolean)));
    const fs = groupSrc(rows);
    return `<tr class="skc-grp" data-skcg="${esc(date)}"><td colspan="7"><div class="skc-gh">
      <span class="skc-gd"><b class="mono">${esc(dot(date) || "-")}</b> <span class="skc-wd">${wday(date)}</span></span>
      <span class="skc-gw">${esc(w.join(" · ") || "점검자 미기재")}</span><span class="skc-gn">지적 <b class="mono">${n}</b>건</span>
      <span class="skc-gp" role="img" aria-label="${esc("개선완료 " + d + " / " + n)}"><i style="width:${n ? Math.round(d / n * 100) : 0}%"></i></span><span class="skc-gpt">개선 <b class="mono">${d}/${n}</b></span>
      ${linksHTML(date, rows)}${fs.length ? `<span class="skc-gsrc">${fs.map((f, i) => `<button type="button" class="skc-src" data-skcsrc="${esc(date)}|${i}" data-hint="${esc(f.name || "원본 엑셀")}">${icon("doc", 14)}<span>${esc(srcLabel(f, i, fs.length))}</span></button>`).join("")}</span>` : ""}
    </div></td></tr>`;
  }
  function openSrc(list0, i) {
    if (!list0.length || !window.SemisFiles) return;
    SemisFiles.open(list0.map(f => ({ url: f.url, name: f.name || SemisFiles.nameFromUrl(f.url) })), Math.max(0, Math.min(Number(i) || 0, list0.length - 1)));
  }
  function tableHTML() {
    const base = scopeRows();
    const a = agg(base);
    /* 최근 점검일이 위로 — 같은 점검일 안에서는 등록 순서(결과표 순서) 그대로 */
    wkMemo = {};
    const rs = base.filter(stOK).sort(byDate).sort((x, y) => String(y.date || "").localeCompare(String(x.date || "")));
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
          return (i === 0 || rs[i - 1].date !== r.date ? groupHTML(r.date, rs.filter(x => x.date === r.date)) : "") + `<tr data-skr="${esc(r.id)}" class="is-click${isDone(r) ? "" : " is-open"}">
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
        ${srcOf(r).length ? `<section class="skc-vs"><h4>원본 엑셀 <span class="dc-meta">올린 순서</span></h4><div class="skc-gsrc">${srcOf(r).map((f, i) => `<button type="button" class="skc-src" data-skcvsrc="${i}">${icon("doc", 14)}<span>${esc(srcLabel(f, i, srcOf(r).length))}</span><span class="skc-srcn">${esc(clip(f.name || "", 40))}</span></button>`).join("")}</div></section>` : ""}
      </div>
      <div class="modal-actions">${canW ? '<button type="button" class="link-btn" data-act="edit">수정</button><span class="spacer" style="flex:1"></span>' : ""}
        <button type="button" class="btn btn-ghost" data-act="cancel">닫기</button>${canW && f.st !== "done" ? '<button type="button" class="btn btn-primary" data-act="act">조치 입력</button>' : ""}</div>`, { wide: true });
    $$("#modal-box [data-skcimg]").forEach(b => b.onclick = () => { const [a, k, i] = b.dataset.skcimg.split("|"); openCompare(a, k, i); });
    $$("#modal-box [data-skcvsrc]").forEach(b => b.onclick = () => openSrc(srcOf(r), b.dataset.skcvsrc));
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
  const PASTE_KEY = /Mac|iPhone|iPad/i.test((typeof navigator !== "undefined" && (navigator.platform || navigator.userAgent)) || "") ? "⌘V" : "Ctrl+V";
  function slotsHTML(st, k) {
    const ps = st.p[k], wait = st.wait[k] || 0, room = ps.length + wait < MAXP;
    return `<div class="skc-slots${st.tgt === k ? " is-tgt" : ""}" data-slots="${k}">
      ${ps.map((p, i) => `<div class="skc-slot has"><img src="${esc(p.th || p.url)}" alt="${esc(SLOT_NAME[k] + " " + (i + 1))}"><button type="button" class="skc-rm" data-skcrm="${k}|${i}" aria-label="${esc(SLOT_NAME[k] + " " + (i + 1))} 빼기">${icon("x", 14)}</button></div>`).join("")}
      ${Array.from({ length: wait }, () => '<div class="skc-slot is-busy" role="status"><span class="cfe-spin" aria-hidden="true"></span><span class="sr-only">올리는 중</span></div>').join("")}
      ${room ? `<button type="button" class="skc-slot add" data-skcadd="${k}">${icon("image", 20)}<span>사진</span></button>
      <button type="button" class="skc-slot add skc-pst" data-skcpaste="${k}" aria-label="${esc(SLOT_NAME[k])} 붙여넣기(클립보드)">${icon("clipboard", 20)}<span>붙여넣기</span></button>
      <span class="skc-dz" aria-hidden="true">끌어 놓기 · ${PASTE_KEY}</span>` : ""}
      <input type="file" accept="image/*" multiple hidden data-skcfile="${k}"></div>`;
  }
  /* 붙여넣기 · 끌어 놓기 — 문서 전체에서 한 번만 듣고, 지금 열린 점검 입력 창(curPhoto)에 넘김(창 내용이 바뀌면 끊김).
     창 안 어디에 놓거나 붙여도 받음: 사진 칸 위 = 그 칸, 그 밖 = 마지막에 누른 칸(테두리 표시) */
  let curPhoto = null;
  const livePhoto = () => { if (curPhoto && !curPhoto.root.isConnected) curPhoto = null; return curPhoto; };
  function imgFiles(dt) {
    if (!dt) return [];
    let out = Array.from(dt.files || []);
    if (!out.length) out = Array.from(dt.items || []).filter(it => it && it.kind === "file").map(it => it.getAsFile()).filter(Boolean);
    return out.filter(f => /^image\//.test(f.type || "") || isImgName(f.name));
  }
  const dragHasData = (dt) => !!dt && Array.from(dt.types || []).some(t => t === "Files" || t === "text/uri-list");   // 글자 끌기는 그대로
  if (typeof document !== "undefined") {
    document.addEventListener("paste", (e) => {
      const c = livePhoto();
      if (!c) return;
      const fl = imgFiles(e.clipboardData);
      if (!fl.length) return;                 // 글자 붙여넣기는 그대로
      e.preventDefault();
      c.add(fl, e.target);
    });
    document.addEventListener("dragover", (e) => { const c = livePhoto(); if (!c || !dragHasData(e.dataTransfer)) return; e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = "copy"; c.hover(e.target); });
    document.addEventListener("dragleave", (e) => { const c = livePhoto(); if (c && !e.relatedTarget) c.hover(null); });
    document.addEventListener("drop", (e) => { const c = livePhoto(); if (!c || !dragHasData(e.dataTransfer)) return; e.preventDefault(); c.hover(null); c.drop(e.dataTransfer, e.target); });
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
      wait: { p0: 0, r1: 0, r2: 0 }, jobs: [],
      tgt: opt.focus === "r1" || opt.focus === "r2" ? opt.focus : "p0"   // 붙여넣기 · 끌어 놓기 기본 칸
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
      <label class="evf-check skc-whoall" id="skc-whoall-w" hidden><input type="checkbox" id="skc-whoall"><span class="evf-box" aria-hidden="true">${icon("check", 13)}</span><span id="skc-whoall-t"></span></label>
      <div class="form-row"><label for="skc-text">점검내용</label><textarea id="skc-text" rows="3" maxlength="1000" placeholder="지적 사항과 위험 요인">${esc(v.text)}</textarea></div>
      <div class="skc-fs" data-zone="p0"><div class="skc-fs-h">지적 사진<span class="skc-fs-hint">끌어 놓기 · ${PASTE_KEY} 붙여넣기 — 테두리 칸으로</span></div><div data-slotbox="p0">${slotsHTML(st, "p0")}</div></div>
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
      const pb = $(`[data-skcpaste="${k}"]`, h);
      if (pb) pb.onclick = () => { setTgt(k); pasteFrom(k); };
    }
    /* 붙여넣기 단추 — 클립보드 읽기(브라우저가 허락을 물을 수 있음). 못 읽으면 단축키 안내 */
    async function pasteFrom(k) {
      const cb = navigator.clipboard;
      if (!cb || !cb.read) { toast("이 브라우저에서는 단추로 붙여넣을 수 없습니다 — " + PASTE_KEY + " 를 누르세요.", true); return; }
      let fl = [];
      try {
        const items = await cb.read();
        for (const it of items) {
          const ty = (it.types || []).find(x => /^image\//.test(x));
          if (!ty) continue;
          const b = await it.getType(ty), nm = "clipboard_" + Date.now() + "." + (ty.split("/")[1] || "png").replace("jpeg", "jpg");
          try { fl.push(new File([b], nm, { type: ty })); } catch (e) { b.name = nm; fl.push(b); }
        }
      } catch (e) { toast("클립보드를 읽지 못했습니다 — " + PASTE_KEY + " 를 누르세요.", true); return; }
      if (!fl.length) { toast("클립보드에 사진이 없습니다. 사진을 복사(캡처)한 뒤 다시 누르세요.", true); return; }
      addFiles(k, fl);
    }
    const zoneOf = (el) => {
      if (!el || !el.closest || !box.contains(el)) return "";
      const sg = el.closest("[data-stage]");
      if (sg) return sg.dataset.stage;
      return el.closest('[data-zone="p0"]') ? "p0" : "";
    };
    function setTgt(k) {
      if (!k) return;
      st.tgt = k;
      $$("[data-slots]", box).forEach(h => h.classList.toggle("is-tgt", h.dataset.slots === k));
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
    const root = $(".skc-form", box);
    root.addEventListener("pointerdown", (e) => setTgt(zoneOf(e.target)));
    root.addEventListener("focusin", (e) => setTgt(zoneOf(e.target)));
    curPhoto = {
      root,
      add: (fl, target) => addFiles(zoneOf(target) || st.tgt, fl),
      hover: (target) => { const k = target ? zoneOf(target) || st.tgt : ""; $$("[data-slots]", box).forEach(h => h.classList.toggle("is-drop", h.dataset.slots === k)); },
      drop: (dt, target) => {
        const fl = imgFiles(dt);
        if (fl.length) { const k = zoneOf(target) || st.tgt; setTgt(k); addFiles(k, fl); return; }
        if (dt && Array.from(dt.files || []).length) { toast("사진 파일만 올릴 수 있습니다.", true); return; }
        toast("웹 페이지의 그림은 바로 넣을 수 없습니다 — 파일로 저장해 끌어 놓거나, 그림 복사 후 " + PASTE_KEY + " 로 붙여넣으세요.", true);
      }
    };
    /* 같은 날 점검자 — 같은 점검일의 다른 기록에 점검자를 함께 채우는 선택(비어 있는 것만이면 기본 체크).
       새 기록은 같은 날 기록의 점검자가 한 사람이면 빈 칸에 미리 넣는다 */
    const sameDay = (d) => list().filter(r => r && r !== c && r.date === d);
    let whoTouched = false;
    const paintWhoAll = () => {
      const w = $("#skc-whoall-w"), cb = $("#skc-whoall"), d = $("#skc-date").value, who = norm($("#skc-who").value);
      const diff = isISO(d) && who ? sameDay(d).filter(r => norm(r.who) !== who) : [];
      w.hidden = !diff.length;
      if (!diff.length) { cb.checked = false; return; }
      const blank = diff.filter(r => !norm(r.who)).length, other = diff.length - blank;
      $("#skc-whoall-t").textContent = "같은 날(" + dot(d) + ") 다른 점검 " + diff.length + "건의 점검자도 '" + who + "'(으)로 채우기"
        + (other ? " — 다른 점검자 " + other + "건 포함" : " — 비어 있는 " + blank + "건");
      if (!whoTouched) cb.checked = !other;
    };
    const prefillWho = () => {
      if (c || norm($("#skc-who").value)) return;
      const ws = Array.from(new Set(sameDay($("#skc-date").value).map(r => norm(r.who)).filter(Boolean)));
      if (ws.length === 1) $("#skc-who").value = ws[0];
    };
    $("#skc-whoall").onchange = () => { whoTouched = true; };
    const onDate = () => { prefillWho(); whoTouched = false; paintWhoAll(); };
    $("#skc-date").addEventListener("change", onDate);
    $("#skc-who").addEventListener("input", paintWhoAll);
    $$("[data-skcday]", box).forEach(b => b.onclick = () => { $("#skc-date").value = b.dataset.skcday; onDate(); });
    $$("[data-skcwho]", box).forEach(b => b.onclick = () => { $("#skc-who").value = b.dataset.skcwho; paintWhoAll(); });
    prefillWho(); paintWhoAll();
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
      const fill = rec.who && $("#skc-whoall").checked && !$("#skc-whoall-w").hidden ? sameDay(date).filter(r => norm(r.who) !== rec.who) : [];
      if (c) { Object.assign(c, rec); delete c.chk; } else D()[KEY].push(Object.assign({ id: uid() }, rec));
      fill.forEach(r => { r.who = rec.who; });
      SeMIS.save();
      yearF = date.slice(0, 4); monF = date.slice(5, 7);
      toast(fill.length ? "저장했습니다 — 같은 날 " + fill.length + "건의 점검자도 '" + rec.who + "'(으)로 채웠습니다." : "저장했습니다.");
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
  /* 보고서 · 엑셀 창 — 기간(월 · 연) · 사진 넣기. mode "xlsx" = 엑셀이 주 단추 */
  function reportForm(mode) {
    const xl = mode === "xlsx";
    const ys = years().length ? years() : [todayISO().slice(0, 4)];
    const st = { kind: monF ? "m" : "y", y: yearF || ys[0], m: monF || todayISO().slice(5, 7), ph: true };
    const bx = `<button type="button" class="btn ${xl ? "btn-primary" : "btn-ghost"}" data-act="xlsx">${icon("down", 16)}<span>엑셀 내려받기</span></button>`;
    const bp = `<button type="button" class="btn ${xl ? "btn-ghost" : "btn-primary"}" data-act="pdf">${icon("print", 16)}<span>PDF 보고서</span></button>`;
    openModal(`<h3>${xl ? "엑셀 내려받기" : "보고서"}</h3>
      <div class="seg" role="group" aria-label="기간 단위">${[["m", "월"], ["y", "연"]].map(([k, lb]) => `<button type="button" class="seg-btn" data-skck="${k}" aria-pressed="${k === st.kind}">${lb}</button>`).join("")}</div>
      <div class="form-grid" id="skc-pfs"></div>
      <label class="skc-chk"><input type="checkbox" id="skc-pph" checked> 사진 넣기</label>
      <p class="skc-pinfo" id="skc-pinfo" aria-live="polite"></p>
      <p class="skc-pinfo skc-xinfo" id="skc-xinfo"></p>
      <div class="skc-prog" id="skc-xprog" hidden><div class="skc-prog-t" id="skc-xprog-t" role="status"></div><div class="skc-prog-b"><i id="skc-xprog-i"></i></div></div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">닫기</button>${xl ? bp + bx : bx + bp}</div>`);
    let busy = false;
    const period = () => periodOf(st.kind, st.y, st.m);
    const info = () => {
      const p = period(), a = agg(p.rows);
      $("#skc-pinfo").textContent = p.label + " · " + (a.n ? a.n + "건 (완료 " + a.done + " · 진행 " + a.prog + ")" : "점검 내역 없음");
      $("#skc-xinfo").textContent = "엑셀 = 가져온 엑셀과 같은 양식 · " + (st.kind === "y" ? st.y + "년 원본 + 1월~12월 시트" : Number(st.m) + "월 시트");
      $("#modal-box [data-act=pdf]").disabled = busy || !a.n;
      $("#modal-box [data-act=xlsx]").disabled = busy || !a.n;
    };
    const paint = () => {
      $("#skc-pfs").innerHTML = `<div class="form-row"><label for="skc-py">연도</label><select id="skc-py">${ys.map(y => `<option value="${y}"${y === st.y ? " selected" : ""}>${y}년</option>`).join("")}</select></div>`
        + (st.kind === "m" ? `<div class="form-row"><label for="skc-pm">월</label><select id="skc-pm">${Array.from({ length: 12 }, (_, i) => pad(i + 1)).map(m => `<option value="${m}"${m === st.m ? " selected" : ""}>${Number(m)}월</option>`).join("")}</select></div>` : "");
      $("#skc-py").onchange = () => { st.y = $("#skc-py").value; info(); };
      const pm = $("#skc-pm"); if (pm) pm.onchange = () => { st.m = pm.value; info(); };
      $$("#modal-box [data-skck]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.skck === st.kind)));
      info();
    };
    $$("#modal-box [data-skck]").forEach(b => b.onclick = () => { if (!busy) { st.kind = b.dataset.skck; paint(); } });
    paint();
    $("#skc-pph").onchange = () => { st.ph = $("#skc-pph").checked; };
    $("#modal-box [data-act=cancel]").onclick = () => { if (!busy) closeModal(); };
    $("#modal-box [data-act=pdf]").onclick = () => { const p = period(); closeModal(); printDoc(reportHTML(p, st.ph), TITLE + " 보고서"); };
    $("#modal-box [data-act=xlsx]").onclick = async () => {
      if (busy) return;
      const p = period();
      if (!p.rows.length) return;
      busy = true; info();
      $$("#modal-box [data-skck], #skc-py, #skc-pm, #skc-pph, #modal-box [data-act=cancel]").forEach(el => { el.disabled = true; });
      const pg = $("#skc-xprog"), pt = $("#skc-xprog-t"), pi = $("#skc-xprog-i");
      pg.hidden = false; pt.textContent = st.ph ? "사진 받는 중…" : "엑셀 만드는 중…";
      try {
        const res = await xlsxFile(p, st.ph, (n, t) => { pt.textContent = "사진 받는 중 " + n + " / " + t; pi.style.width = (n / Math.max(1, t) * 100).toFixed(1) + "%"; });
        pt.textContent = "내려받는 중…";
        saveBytes(res.u8, res.name);
        closeModal();
        toast("엑셀을 내려받았습니다 — " + res.name + (st.ph ? " · 사진 " + res.photos + "장" : "") + (res.fail ? " (못 받은 사진 " + res.fail + "장)" : ""), !!res.fail);
      } catch (e) {
        busy = false;
        $$("#modal-box [data-skck], #skc-py, #skc-pm, #skc-pph, #modal-box [data-act=cancel]").forEach(el => { el.disabled = false; });
        info();
        pt.textContent = "엑셀을 만들지 못했습니다. 다시 시도하세요.";
      }
    };
  }

  /* ── 엑셀 내려받기 — 가져온 '안전점검 진행결과' 엑셀과 같은 양식.
     연 = 'YYYY년 원본'(달별 요약 + 전체 목록) + 1월~12월 시트, 월 = 그 달 시트 하나.
     칸 폭 · 줄 높이 · 색 · 머리줄 · 틀 고정 · 인쇄(A4 가로 · 폭 맞춤 · 머리줄 반복 · 쪽 번호)를 원본대로.
     사진은 칸 위 그림(같은 사진은 파일 하나를 함께 씀). 1차 · 2차 칸 = (설명) · 개선완료/진행중 · ('26.11.17) — 사진이 있으면 글자는 오른쪽.
     이 파일을 다시 가져오면 '이미 있음'으로 맞물린다 ── */
  const XL_ORG = "인천화물서비스지점", XL_PART = "[안전보안파트]";
  const XL_W = {
    mon: [1.1640625, 5.5, 11.1640625, 7.33203125, 14.6640625, 37.33203125, 62, 29.83203125, 29.83203125],
    src: [1.1640625, 11.6640625, 11.1640625, 7.33203125, 14.6640625, 37.33203125, 62, 29.83203125, 29.83203125, 29.83203125]
  };
  const XS = { TITLE: 1, HEAD12: 2, VAL12: 3, PCT12: 4, COLH: 5, NO: 6, DATE: 7, CG: 8, TXT: 9, PIC: 10, RES: 11, RESR: 12, NOW: 13, PICT: 14, RESW: 15, RESWR: 16,
    SH_GRAY: 17, SH_GREEN: 18, SH_YEL: 19, SM: 20, S_GRAY_PCT: 21, S_GREEN_PCT: 22, S_YEL_PCT: 23 };
  const EMU = 9525, ROW_PX = 122, ROW_MAX = 545, BOX_H = 112, LINE_PX = 20;   // 맑은 고딕 11pt 한 줄 ≈ 20px          // 91.5pt = 122px · 엑셀 줄 높이 한도 409pt
  const colPx = (w) => Math.floor((256 * w + Math.floor(128 / 7)) / 256 * 7);   // 가져오기(sheetRecs)와 같은 셈
  const xesc = (s) => String(s == null ? "" : s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F￾￿]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const serialOf = (iso) => (Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 864e5;
  const yyd = (iso) => "('" + iso.slice(2, 4) + "." + Number(iso.slice(5, 7)) + "." + iso.slice(8, 10) + ")";
  const twPx = (s) => Array.from(String(s || "")).reduce((n, ch) => n + (ch.charCodeAt(0) >= 0x1100 ? 15 : ch === " " ? 4 : 8), 0);   // 맑은 고딕 11pt 어림
  const colName = (i) => String.fromCharCode(65 + i);
  /* 낱말 사이에서만 줄을 나눔(다시 가져오면 줄바꿈 = 띄어쓰기라 설명이 그대로) */
  function wrapWords(s, max) {
    const out = [];
    let cur = "";
    norm(s).split(" ").filter(Boolean).forEach(w => { const t = cur ? cur + " " + w : w; if (cur && twPx(t) > max) { out.push(cur); cur = w; } else cur = t; });
    if (cur) out.push(cur);
    return out;
  }
  /* 그림 바이트 → { ext, w, h } — 엑셀이 바로 여는 JPEG · PNG · GIF 만(나머지는 null → JPEG 로 바꿈) */
  function imgInfo(u8) {
    if (!u8 || u8.length < 24) return null;
    if (u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4E && u8[3] === 0x47) {
      const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
      return { ext: "png", w: dv.getUint32(16), h: dv.getUint32(20) };
    }
    if (u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46) return { ext: "gif", w: u8[6] | (u8[7] << 8), h: u8[8] | (u8[9] << 8) };
    if (u8[0] === 0xFF && u8[1] === 0xD8) {
      let p = 2;
      while (p + 8 < u8.length) {
        if (u8[p] !== 0xFF) { p++; continue; }
        const m = u8[p + 1];
        if (m === 0xFF) { p++; continue; }
        if (m === 0x01 || (m >= 0xD0 && m <= 0xD8)) { p += 2; continue; }
        if (m === 0xD9 || m === 0xDA) break;
        if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return { ext: "jpeg", h: (u8[p + 5] << 8) | u8[p + 6], w: (u8[p + 7] << 8) | u8[p + 8] };
        p += 2 + ((u8[p + 2] << 8) | u8[p + 3]);
      }
      return { ext: "jpeg", w: 0, h: 0 };
    }
    return null;
  }
  /* 사진 여러 장 → 칸 안 왼쪽부터 나란히(상자 boxW × BOX_H 안, 줄 가운데) */
  function placePics(list, x0, boxW, rowPx) {
    const n = list.length;
    if (!n || boxW < 24) return [];
    const gap = 4, slot = (boxW - gap * (n - 1)) / n;
    let x = x0;
    return list.map(pi => {
      const w0 = pi.w || 4, h0 = pi.h || 3;
      const s = Math.min(slot / w0, BOX_H / h0);
      const w = Math.max(8, Math.round(w0 * s)), h = Math.max(8, Math.round(h0 * s));
      const o = { url: pi.url, x: Math.round(x), y: Math.max(2, Math.round((Math.min(rowPx, ROW_PX + 40) - h) / 2)), w, h };
      x += w + gap;
      return o;
    });
  }
  const picsOf = (ps, pics) => (pics ? ps.map(p => { const i = pics.get(p.url); return i ? { url: p.url, w: i.w, h: i.h } : null; }).filter(Boolean) : []);
  /* 1차 · 2차 칸 → { text, lines, pw(사진 자리 폭), pics } */
  function stageCellXl(s, cw, pics) {
    if (!s) return { text: "", lines: 0, pw: 0, pics: [] };
    const base = [ST[s.st].label].concat(s.date ? [yyd(s.date)] : []);
    const ps = picsOf(s.photos, pics);
    if (!ps.length) {
      const nl = s.note ? wrapWords(s.note, cw - 16) : [];
      return { text: nl.concat(base).join("\n"), lines: nl.length + base.length, pw: 0, pics: [] };
    }
    const bw = Math.max.apply(null, base.map(twPx));
    const nl = s.note ? wrapWords(s.note, Math.min(Math.max(bw, 120), Math.round(cw * 0.6))) : [];
    const tw = Math.max.apply(null, [bw].concat(nl.map(twPx)));
    return { text: nl.concat(base).join("\n"), lines: nl.length + base.length, pw: Math.max(40, cw - tw - 18), pics: ps };
  }
  /* 시트 모델 — cells: 줄 → [[열 번호, { v, s, f }]] · hts: 줄 → pt · imgs: 그림 자리 */
  function xlSheet(name, kind) { return { name, kind, cells: {}, hts: {}, merges: [], imgs: [], last: 0, view: {} }; }
  function put(sh, ref, v, s, f) {
    const m = /^([A-Z])(\d+)$/.exec(ref), r = Number(m[2]), c = m[1].charCodeAt(0) - 65;
    (sh.cells[r] = sh.cells[r] || []).push([c, { v, s, f }]);
    if (r > sh.last) sh.last = r;
  }
  /* 기록 줄 하나(번호 · 점검일 · 점검자 · 분류항목 · 점검내용 · 사진자료 · 1차 · 2차 [· 3차]) */
  function recRow(sh, r, i, rec, pics) {
    const src = sh.kind === "src", W = XL_W[sh.kind];
    const g = colPx(W[6]), hw = colPx(W[7]), fw = colPx(W[5]);
    const s1 = stageCellXl(stageOf(rec, "r1"), hw, pics), s2 = stageCellXl(stageOf(rec, "r2"), hw, pics);
    const fLines = String(rec.text || "").split(/\n/).reduce((n, p) => n + Math.max(1, Math.ceil(twPx(norm(p)) / (fw - 12))), 0);
    const px = Math.min(ROW_MAX, Math.max(ROW_PX, fLines * LINE_PX + 12, s1.lines * LINE_PX + 12, s2.lines * LINE_PX + 12));
    sh.hts[r] = Math.round(px * 0.75 * 4) / 4;
    put(sh, "B" + r, i + 1, src ? XS.NOW : XS.NO);
    put(sh, "C" + r, isISO(rec.date) ? serialOf(rec.date) : "", XS.DATE);
    put(sh, "D" + r, rec.who || "", XS.CG);
    put(sh, "E" + r, rec.cat || "산업안전", XS.CG);
    put(sh, "F" + r, String(rec.text || "").trim(), XS.TXT);
    put(sh, "G" + r, "", src ? XS.PICT : XS.PIC);
    put(sh, "H" + r, s1.text, s1.pics.length ? XS.RESR : XS.RES);
    put(sh, "I" + r, s2.text, src ? (s2.pics.length ? XS.RESWR : XS.RESW) : (s2.pics.length ? XS.RESR : XS.RES));
    if (src) put(sh, "J" + r, "", XS.RESW);
    const p0 = picsOf(photosOf(rec.photos), pics);
    [[6, p0, g - 8], [7, s1.pics, s1.pw], [8, s2.pics, s2.pw]].forEach(([c, list, bw]) => {
      placePics(list, 4, bw, px).forEach(o => sh.imgs.push(Object.assign({ col: c, row: r - 1 }, o)));
    });
  }
  function monthSheet(y, m, pics) {
    const ym = y + "-" + pad(m), rs = list().filter(r => inYM(r, ym)).sort(byDate), a = agg(rs);
    const sh = xlSheet(m + "월", "mon");
    [1, 2, 3].forEach(r => { sh.hts[r] = 34.5; }); sh.hts[4] = 25.5;
    put(sh, "B1", XL_ORG, XS.TITLE); put(sh, "C1", "", XS.TITLE); put(sh, "D1", "", XS.TITLE);
    put(sh, "B2", XL_PART, XS.TITLE); put(sh, "C2", "", XS.TITLE); put(sh, "D2", "", XS.TITLE);
    sh.merges.push("B1:D1", "B2:D2");
    [["E1", "점검 월"], ["F1", "안전점검 건수(건)"], ["G1", "조치 완료 건수"], ["H1", "진행 건수"], ["I1", "당월 조치 완료율"]].forEach(([ref, v]) => put(sh, ref, v, XS.HEAD12));
    const last = 4 + rs.length;
    put(sh, "E2", m + "월", XS.VAL12);
    put(sh, "F2", a.n, XS.VAL12, a.n ? "COUNTA(C5:C" + last + ")" : "");
    put(sh, "G2", a.done, XS.VAL12);
    put(sh, "H2", a.prog, XS.VAL12, "F2-G2");
    put(sh, "I2", a.n ? a.done / a.n : "", XS.PCT12, a.n ? "G2/F2" : "");   // 원본 엑셀과 같은 식(조치 완료 ÷ 점검)
    ["번호", "점검일", "점검자", "분류항목", "점검내용", "사진자료", "1차", "2차"].forEach((v, i) => put(sh, colName(i + 1) + "4", v, XS.COLH));
    rs.forEach((rec, i) => recRow(sh, 5 + i, i, rec, pics));
    sh.view = { freeze: 4, titles: "$4:$4", n: a.n };
    return sh;
  }
  function sourceSheet(y, pics) {
    const rs = list().filter(r => inY(r, y)).sort(byDate);
    const sh = xlSheet(y + "년 원본", "src");
    sh.hts[1] = 4.5; for (let r = 2; r <= 14; r++) sh.hts[r] = 17; sh.hts[15] = 34.5; sh.hts[16] = 25.5;
    [["E2", "안전점검(건)", XS.SH_GRAY], ["F2", "조치 완료(건)", XS.SH_GREEN], ["G2", "조치 완료율(%)", XS.SH_GREEN], ["H2", "진행(건)", XS.SH_YEL], ["I2", "진행율(%)", XS.SH_YEL], ["J2", "당월 조치 완료율", XS.SH_GRAY]]
      .forEach(([ref, v, s]) => put(sh, ref, v, s));
    for (let m = 1; m <= 12; m++) {
      const r = m + 2, a = agg(rs.filter(x => inYM(x, y + "-" + pad(m))));
      put(sh, "D" + r, m + "월", XS.SM);
      put(sh, "E" + r, a.n || "", XS.SH_GRAY);
      put(sh, "F" + r, a.n ? a.done : "", XS.SH_GREEN);
      put(sh, "G" + r, a.n ? a.done / a.n : "", XS.S_GREEN_PCT, a.n ? "F" + r + "/E" + r : "");
      put(sh, "H" + r, a.n ? a.prog : "", XS.SH_YEL, a.n ? "E" + r + "-F" + r : "");
      put(sh, "I" + r, a.n ? a.prog / a.n : "", XS.S_YEL_PCT, a.n ? "H" + r + "/E" + r : "");
      put(sh, "J" + r, a.n ? a.done / a.n : "", XS.S_GRAY_PCT, a.n ? "F" + r + "/E" + r : "");   // 원본 엑셀과 같은 식(조치 완료 ÷ 점검)
    }
    ["번호", "점검일", "점검자", "분류항목", "점검내용", "사진자료", "1차", "2차", "3차"].forEach((v, i) => put(sh, colName(i + 1) + "16", v, XS.COLH));
    rs.forEach((rec, i) => recRow(sh, 17 + i, i, rec, pics));
    sh.view = { freeze: 0, titles: "$16:$16", n: rs.length };
    return sh;
  }
  /* p = periodOf(…) → 시트 목록 */
  function xlSheets(p, pics) {
    if (p.kind === "m") return [monthSheet(p.ym.slice(0, 4), Number(p.ym.slice(5, 7)), pics)];
    const out = [sourceSheet(p.y, pics)];
    for (let m = 1; m <= 12; m++) out.push(monthSheet(p.y, m, pics));
    return out;
  }
  const xlUrls = (p) => {
    const s = new Set();
    p.rows.forEach(r => { photosOf(r.photos).forEach(x => s.add(x.url)); ["r1", "r2"].forEach(k => { const g = stageOf(r, k); if (g) g.photos.forEach(x => s.add(x.url)); }); });
    return Array.from(s);
  };
  const XL_STYLES = (() => {
    const font = (b, sz) => `<font>${b ? "<b/>" : ""}<sz val="${sz}"/><color rgb="FF000000"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font>`;
    const fill = (rgb) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
    const bd = (st) => `<border><left style="${st}"><color indexed="64"/></left><right style="${st}"><color indexed="64"/></right><top style="${st}"><color indexed="64"/></top><bottom style="${st}"><color indexed="64"/></bottom><diagonal/></border>`;
    const AL = { c: 'horizontal="center" vertical="center"', cw: 'horizontal="center" vertical="center" wrapText="1"', lw: 'horizontal="left" vertical="center" wrapText="1"', rw: 'horizontal="right" vertical="center" wrapText="1"' };
    /* [숫자 서식, 글꼴, 채움, 테두리, 맞춤] — 글꼴 0 기본 11 · 1 굵게 11 · 2 굵게 12 · 3 12 · 4 9 / 채움 2 연두 · 3 하늘 · 4 회색 · 5 초록 · 6 노랑 · 7 흰색 / 테두리 1 가는 선 · 2 아주 가는 선 */
    const X = [null, [0, 1, 2, 1, "c"], [0, 2, 2, 1, "cw"], [0, 3, 0, 1, "c"], [9, 3, 0, 1, "c"], [0, 1, 3, 1, "cw"], [0, 0, 0, 1, "c"], [14, 0, 2, 1, "c"], [0, 0, 2, 1, "c"],
      [0, 0, 2, 1, "lw"], [0, 4, 2, 2, "lw"], [0, 0, 2, 1, "cw"], [0, 0, 2, 1, "rw"], [0, 0, 7, 1, "c"], [0, 0, 2, 1, "lw"], [0, 0, 7, 1, "cw"], [0, 0, 7, 1, "rw"],
      [0, 1, 4, 1, "c"], [0, 1, 5, 1, "c"], [0, 1, 6, 1, "c"], [0, 1, 0, 1, "c"], [9, 1, 4, 1, "c"], [9, 1, 5, 1, "c"], [9, 1, 6, 1, "c"]];
    const xfs = X.map(x => (x ? `<xf numFmtId="${x[0]}" fontId="${x[1]}" fillId="${x[2]}" borderId="${x[3]}" xfId="0"${x[0] ? ' applyNumberFormat="1"' : ""} applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment ${AL[x[4]]}/></xf>`
      : '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'));
    return `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="5">${font(false, 11)}${font(true, 11)}${font(true, 12)}${font(false, 12)}${font(false, 9)}</fonts>`
      + `<fills count="8"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${["E2EFDA", "B4C6E7", "EDEDED", "A9D08E", "FFF2CC", "FFFFFF"].map(fill).join("")}</fills>`
      + `<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border>${bd("thin")}${bd("hair")}</borders>`
      + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs>`
      + `<cellStyles count="1"><cellStyle name="표준" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  })();
  /* 시트 모델 + 사진(media) → zip 항목 */
  function xlParts(sheets, pics, active) {
    const XD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const NSM = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", NSR = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", PR = "http://schemas.openxmlformats.org/package/2006/relationships";
    const te = new TextEncoder(), parts = [], media = new Map();
    const mediaOf = (url) => { if (!media.has(url)) { const pi = pics.get(url); media.set(url, { name: "image" + (media.size + 1) + "." + pi.ext, data: pi.data }); } return media.get(url).name; };
    sheets.forEach((sh, si) => {
      const n = si + 1, W = XL_W[sh.kind];
      let data = "";
      const rows = Object.keys(Object.assign({}, sh.hts, sh.cells)).map(Number).sort((a, b) => a - b);
      rows.forEach(r => {
        const cs = (sh.cells[r] || []).slice().sort((a, b) => a[0] - b[0]);
        const ht = sh.hts[r] ? ` ht="${sh.hts[r]}" customHeight="1"` : "";
        data += `<row r="${r}"${ht}>${cs.map(([c, o]) => {
          const ref = colName(c) + r, st = o.s ? ` s="${o.s}"` : "";
          if (o.f) return `<c r="${ref}"${st}><f>${xesc(o.f)}</f>${o.v === "" || o.v == null ? "" : `<v>${o.v}</v>`}</c>`;
          if (typeof o.v === "number") return `<c r="${ref}"${st}><v>${o.v}</v></c>`;
          if (o.v === "" || o.v == null) return `<c r="${ref}"${st}/>`;
          return `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${xesc(o.v)}</t></is></c>`;
        }).join("")}</row>`;
      });
      const lastCol = colName(W.length - 1), dim = "B1:" + lastCol + Math.max(sh.last, 2);
      const sel = si === active ? ' tabSelected="1"' : "";
      const pane = sh.view.freeze ? `<pane ySplit="${sh.view.freeze}" topLeftCell="A${sh.view.freeze + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="B${sh.view.freeze + 1}" sqref="B${sh.view.freeze + 1}"/>` : '<selection activeCell="B2" sqref="B2"/>';
      const src = sh.kind === "src";
      const imgs = sh.imgs.filter(o => pics && pics.get(o.url));
      parts.push({ name: `xl/worksheets/sheet${n}.xml`, text: XD + `<worksheet xmlns="${NSM}" xmlns:r="${NSR}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="${dim}"/>`
        + `<sheetViews><sheetView showGridLines="0"${sel} zoomScale="75" zoomScaleNormal="75" workbookViewId="0">${pane}</sheetView></sheetViews>`
        + `<sheetFormatPr baseColWidth="10" defaultColWidth="9" defaultRowHeight="91.5" customHeight="1"/>`
        + `<cols>${W.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>`
        + `<sheetData>${data}</sheetData>${sh.merges.length ? `<mergeCells count="${sh.merges.length}">${sh.merges.map(m => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` : ""}`
        + `<printOptions horizontalCentered="1"/>`
        + (src ? '<pageMargins left="0.63" right="0.24" top="0.32" bottom="0.32" header="0.16" footer="0.16"/>' : '<pageMargins left="0.63" right="0.63" top="0.79" bottom="0.4" header="0.16" footer="0.16"/>')
        + `<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;C&amp;P/&amp;N</oddFooter></headerFooter>`
        + (imgs.length ? '<drawing r:id="rId1"/>' : "") + `</worksheet>` });
      if (!imgs.length) return;
      parts.push({ name: `xl/worksheets/_rels/sheet${n}.xml.rels`, text: XD + `<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="${NSR}/drawing" Target="../drawings/drawing${n}.xml"/></Relationships>` });
      const rid = new Map(), rels = [];
      const anchors = imgs.map((o, k) => {
        const mn = mediaOf(o.url);
        if (!rid.has(mn)) { rid.set(mn, "rId" + (rid.size + 1)); rels.push(`<Relationship Id="${rid.get(mn)}" Type="${NSR}/image" Target="../media/${mn}"/>`); }
        const nm = (o.col === 6 ? "지적 사진" : o.col === 7 ? "1차 사진" : "2차 사진") + " " + (o.row + 1) + "행";
        return `<xdr:oneCellAnchor><xdr:from><xdr:col>${o.col}</xdr:col><xdr:colOff>${o.x * EMU}</xdr:colOff><xdr:row>${o.row}</xdr:row><xdr:rowOff>${o.y * EMU}</xdr:rowOff></xdr:from><xdr:ext cx="${o.w * EMU}" cy="${o.h * EMU}"/>`
          + `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${k + 2}" name="${xesc(nm)}" descr="${xesc(nm)}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>`
          + `<xdr:blipFill><a:blip r:embed="${rid.get(mn)}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${o.w * EMU}" cy="${o.h * EMU}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`;
      });
      parts.push({ name: `xl/drawings/drawing${n}.xml`, text: XD + `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${NSR}">${anchors.join("")}</xdr:wsDr>` });
      parts.push({ name: `xl/drawings/_rels/drawing${n}.xml.rels`, text: XD + `<Relationships xmlns="${PR}">${rels.join("")}</Relationships>` });
    });
    const names = sheets.map(s => s.name);
    const exts = Array.from(new Set(Array.from(media.values()).map(m => m.name.split(".").pop())));
    const head = [
      { name: "[Content_Types].xml", text: XD + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${exts.map(e => `<Default Extension="${e}" ContentType="image/${e}"/>`).join("")}<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}${parts.filter(p => /^xl\/drawings\/drawing\d+\.xml$/.test(p.name)).map(p => `<Override PartName="/${p.name}" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
      { name: "_rels/.rels", text: XD + `<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="${NSR}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
      { name: "xl/workbook.xml", text: XD + `<workbook xmlns="${NSM}" xmlns:r="${NSR}"><bookViews><workbookView activeTab="${active}"/></bookViews><sheets>${names.map((nm, i) => `<sheet name="${xesc(nm)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>`
        + `<definedNames>${sheets.map((s, i) => `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${xesc(s.name.replace(/'/g, "''"))}'!${s.view.titles}</definedName>`).join("")}</definedNames><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>` },
      { name: "xl/_rels/workbook.xml.rels", text: XD + `<Relationships xmlns="${PR}">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NSR}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${NSR}/styles" Target="styles.xml"/></Relationships>` },
      { name: "xl/styles.xml", text: XD + XL_STYLES }
    ];
    return head.concat(parts).map(p => ({ name: p.name, data: te.encode(p.text) }))
      .concat(Array.from(media.values()).map(m => ({ name: "xl/media/" + m.name, data: m.data, store: true })));
  }
  /* 사진 받기(서명은 한 번에 · 받기는 여섯 개씩) → Map(url → { data, ext, w, h }) */
  async function xlFetch(urls, onStep) {
    const FA = window.SemisFileAuth, map = new Map();
    let i = 0, n = 0, fail = 0;
    const one = async (u) => {
      const src = FA && FA.resolve ? (await FA.resolve(u)) || u : u;
      const r = await fetch(src);
      if (!r || !r.ok) throw new Error("http");
      let data = new Uint8Array(await r.arrayBuffer()), inf = imgInfo(data);
      if (!inf) {   // HEIC · WebP 등 → JPEG
        const b = await shrinkTo(await loadImg(new Blob([data])), BIG, 0.85);
        data = new Uint8Array(await new Response(b).arrayBuffer()); inf = imgInfo(data);
        if (!inf) throw new Error("fmt");
      }
      return Object.assign({ data }, inf);
    };
    const worker = async () => {
      while (i < urls.length) {
        const u = urls[i++];
        try { map.set(u, await one(u)); } catch (e) { try { map.set(u, await one(u)); } catch (e2) { fail++; } }
        n++; if (onStep) onStep(n, urls.length);
      }
    };
    if (FA && FA.resolve) await Promise.all(urls.map(u => Promise.resolve(FA.resolve(u)).catch(() => u)));   // 서명을 한 번에(묶음 요청) — 하나씩이면 수십 번 왕복
    await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
    return { map, fail };
  }
  const xlName = (p) => "안전점검진행결과_" + (p.kind === "m" ? p.ym.slice(0, 4) + "_" + Number(p.ym.slice(5, 7)) + "월" : p.y) + ".xlsx";
  /* p = periodOf(…) → { u8, name, photos, fail } */
  async function xlsxFile(p, withPhotos, onStep) {
    if (!window.SemisHwpx || !SemisHwpx.zip) throw new Error("zip");
    const got = withPhotos ? await xlFetch(xlUrls(p), onStep) : { map: new Map(), fail: 0 };
    const sheets = xlSheets(p, withPhotos ? got.map : null);
    let active = 0;
    if (p.kind === "y") { const lastM = p.rows.length ? Number(p.rows[p.rows.length - 1].date.slice(5, 7)) : 0; active = lastM || 0; }
    const u8 = await SemisHwpx.zip(xlParts(sheets, got.map, active));
    return { u8, name: xlName(p), photos: got.map.size, fail: got.fail, sheets: sheets.map(s => s.name) };
  }
  function saveBytes(u8, name) {
    const blob = new Blob([u8], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = name; a.rel = "noopener";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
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
    let st = "prog", note;
    if (/진행\s*중$/.test(s)) note = norm(s.replace(/\s*진행\s*중$/, ""));   // 내려받은 엑셀 — (설명) 진행중 (날짜)
    else {
      if (/개선\s*완료|조치\s*완료|시정\s*완료|완료$/.test(s)) st = "done";
      else if (/^안전\s*교육/.test(s)) st = "done";
      note = norm(s.replace(/\s*개선\s*완료\s*$/, ""));
    }
    return { st, date, note: note === "개선완료" ? "" : note };
  }
  /* 순회점검 결과표 개선 칸 — 위험성 감소대책(설명) · 개선 여부(Yes = 개선완료, 그 밖 = 진행중) · 개선 완료일(개선 예정일). 셋 다 비면 조치 전 */
  function patrolResult(act, ok, due) {
    const note = norm(act).slice(0, 300), yn = norm(ok), date = dateCell(due);
    if (!note && !yn && !date) return null;
    return { st: /^(y|yes|o|예|완료|개선\s*완료)$/i.test(yn) ? "done" : "prog", date, note };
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
      } else if (at("점검일자") >= 0 && grid[i + 1]) {
        /* 사업장 순회점검 결과표 — 두 줄 머리(점검일자 · 개선 여부 · 개선 완료일 / 유해·위험요인 · 개선 전 사진 · 위험성 감소대책 · 개선 후 사진).
           위험성 평가(가능성 · 중대성) · 분류 · 위치 · 담당자 칸은 읽지 않는다 */
        const sub = grid[i + 1] || [];
        const at2 = (name) => sub.findIndex(v => typeof v === "string" && norm(v).replace(/\s/g, "") === name);
        const pre = (r, name) => r.findIndex(v => typeof v === "string" && norm(v).replace(/\s/g, "").indexOf(name) === 0);
        if (at2("유해·위험요인") < 0) continue;
        hr = i + 1;
        col = { date: at("점검일자"), who: -1, cat: -1, text: at2("유해·위험요인"), p0: at2("개선전사진"), r1: at2("개선후사진"), r2: -1, r3: -1,
          act: at2("위험성감소대책"), ok: pre(row, "개선여부"), due: pre(row, "개선완료일"), skip: [pre(row, "현재의안전보건조치")].filter(n => n >= 0), patrol: true };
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
    const slots = [["p0", col.p0], ["r1", col.r1], ["r2", col.r2 >= 0 ? col.r2 : -1], ["r2", col.r3]].filter(x => x[1] >= 0)
      .concat((col.skip || []).map(c => ["", c]));   // 순회점검 결과표 '현재의 안전보건조치' 칸 그림은 버림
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
      if (col.patrol) { out.push({ sheet: sh.name, row: i + 1, date, who: "", cat: "", text, r1: patrolResult(g("act"), g("ok"), g("due")), r2: null, pic, patrol: true }); continue; }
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
    return { recs, sheets: parsed.map(x => x.sh.name), hashes, patrol: recs.length > 0 && recs.every(r => r.patrol) };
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
    if (x.patrol) rec.form = "patrol";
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
  /* 원본 엑셀 — 그 점검 기록에 올린 순서대로 [{ url, name, size, h(내용 해시), at, by }] */
  const srcOf = (r) => (Array.isArray(r && r.src) ? r.src : []).filter(f => f && typeof f === "object" && typeof f.url === "string" && f.url);
  function planImport(book) {
    const have = list().slice().sort(byDate);
    const hk = keysOf(have, r => recKey(r.date, r.who, r.text));
    const hmap = new Map(have.map((r, i) => [r.xk || hk[i], r]));
    have.forEach((r, i) => { if (!hmap.has(hk[i])) hmap.set(hk[i], r); });
    /* 순회점검 결과표에는 점검자 칸이 없다 — 점검일 · 내용이 같은 기록(점검자를 나중에 적은 것 포함)을 같은 점검으로 */
    const loose = new Map();
    have.forEach(r => { const k = recKey(r.date, "", r.text); if (!loose.has(k)) loose.set(k, []); loose.get(k).push(r); });
    const used = new Set();
    const fk = keysOf(book.recs, x => recKey(x.date, x.who, x.text));
    const h = book.h || "";
    const items = book.recs.map((x, i) => {
      const rec = toRec(x);
      let old = hmap.get(fk[i]);
      if (!old && x.patrol) old = (loose.get(recKey(x.date, "", x.text)) || []).find(r => !used.has(r.id) && !hmap.has(r.xk || "")) || null;
      if (old) used.add(old.id);
      let state = "new";
      if (old) {
        const sigk = (r, k) => { const s = stageOf(r, k); return JSON.stringify(s ? [s.st, s.date, s.note] : null); };
        const sig = (r) => sigk(r, "r1") + sigk(r, "r2");
        if (x.patrol) {
          /* 개선 결과 파일 — 파일에 개선 칸이 있고 지금과 다르거나, 개선 후 사진이 새로 생긴 줄만 갱신(빈 칸은 지우지 않음) */
          const o1 = stageOf(old, "r1");
          const pics = x.pic.r1.length > 0 && !(o1 && o1.photos.length);
          state = (rec.r1 && sigk(old, "r1") !== sigk(rec, "r1") && !(old.chk && rec.chk)) || pics ? "upd" : "same";
        } else state = sig(old) === sig(rec) || old.chk ? "same" : "upd";
      }
      const link = !!h && state !== "new" && !!old && !srcOf(old).some(f => f.h === h);
      return { key: fk[i], x, rec, old, state, link, ym: x.date.slice(0, 7), nPic: x.pic.p0.length + x.pic.r1.length + x.pic.r2.length };
    });
    const months = Array.from(new Set(items.map(it => it.ym))).sort();
    return { items, months, sheets: book.sheets, file: book.file || "", patrol: !!book.patrol, h };
  }
  function importSummary(plan) {
    return plan.months.map(ym => {
      const its = plan.items.filter(it => it.ym === ym);
      const c = (s) => its.filter(it => it.state === s).length;
      return { ym, n: its.length, add: c("new"), upd: c("upd"), same: c("same"), pics: its.filter(it => it.state === "new").reduce((s, it) => s + it.nPic, 0), chk: its.filter(it => it.state === "new" && it.rec.chk).length };
    });
  }
  /* 실제 반영 — 사진을 올리고(같은 그림은 한 번) 기록을 넣는다. up(그림 바이트, 이름) → 사진 객체 */
  async function applyImport(plan, pick, get, up, onStep, src) {
    const chosen = plan.items.filter(it => pick.has(it.ym) && (it.state === "new" || (it.state === "upd" && pick.has("upd:" + it.key))));
    const linkOnly = src ? plan.items.filter(it => pick.has(it.ym) && it.link && chosen.indexOf(it) < 0) : [];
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
    const sf = src && src.url ? { url: src.url, name: String(src.name || "").slice(0, 160), size: Number(src.size) || 0, h: plan.h || src.h || "", at: stamp, by } : null;
    const addSrc = (r) => { if (!sf) return; const a = srcOf(r); if (sf.h && a.some(f => f.h === sf.h)) return; r.src = a.concat([Object.assign({}, sf)]).slice(-12); };
    const added = [], updated = [], linked = [];
    chosen.forEach(it => {
      const rec = JSON.parse(JSON.stringify(it.rec));
      ["r1", "r2"].forEach(k => { if (rec[k]) rec[k].photos = ph(it.x.pic[k]); });
      if (it.state === "new") {
        rec.photos = ph(it.x.pic.p0);
        delete rec.why;
        const r = Object.assign({ id: uid() }, rec, { xk: it.key, at: stamp, by });
        addSrc(r);
        D()[KEY].push(r); added.push(r.id);
      } else if (it.old) {
        const before = JSON.parse(JSON.stringify(it.old));
        ["r1", "r2"].forEach(k => { if (rec[k]) { if (!rec[k].photos.length) { const o = stageOf(it.old, k); if (o) rec[k].photos = o.photos; } it.old[k] = rec[k]; } });
        if (rec.chk) it.old.chk = true;
        else if (it.rec.form === "patrol" && it.old.chk && !rec.chk) delete it.old.chk;
        it.old.xk = it.key; it.old.at = stamp; it.old.by = by;
        addSrc(it.old);
        updated.push({ id: it.old.id, before });
      }
    });
    linkOnly.forEach(it => { if (!it.old) return; const before = JSON.parse(JSON.stringify(it.old)); addSrc(it.old); linked.push({ id: it.old.id, before }); });
    return { added, updated: updated.concat(linked), changed: updated.length, linked: linked.length, photos: done.size, fail };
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
    inp.onchange = () => importFile((inp.files || [])[0]);
    inp.click();
  }
  async function importFile(file) {
      if (!file || !SeMIS.canEdit()) return;
      if (!/\.xls[xm]$/i.test(file.name)) { toast(/\.xls$/i.test(file.name) ? "엑셀 97-2003(.xls)은 .xlsx 로 저장한 뒤 올리세요." : "엑셀(.xlsx) 파일을 고르세요.", true); return; }
      toast("엑셀을 읽는 중…");
      try {
        const entries = await SemisHwpx.unzip(await file.arrayBuffer());
        const book = await readBook(entries);
        if (book.error) { toast("안전점검 진행결과 양식(점검일 · 점검내용 머리줄)을 찾지 못했습니다.", true); return; }
        book.file = file.name;
        book.h = await hashOf(new Uint8Array(await file.arrayBuffer()));
        importModal(planImport(book), (n) => entries.find(e => e.name === n), file);
      } catch (e) { toast("엑셀 파일을 읽지 못했습니다.", true); }
  }
  function importModal(plan, get, file) {
    const sum = importSummary(plan);
    const upds = plan.items.filter(it => it.state === "upd");
    const chks = plan.items.filter(it => it.state === "new" && it.rec.chk);
    const ymL = (ym) => ym.slice(0, 4) + "년 " + Number(ym.slice(5)) + "월";
    openModal(`<h3>엑셀 가져오기</h3><div class="ur-imbody">
      <p class="ur-imf">${icon("doc", 16)}<span>${esc(plan.file)}${plan.sheets.length ? " · 시트 " + esc(plan.sheets.join(", ")) : ""}</span></p>
      <ul class="ur-iml">${sum.map(s => `<li><label class="ur-imc"><input type="checkbox" data-skcim="${esc(s.ym)}"${s.add ? " checked" : ""}${s.add || s.upd ? "" : " disabled"}><b>${esc(ymL(s.ym))}</b>
          ${s.add ? `<span class="badge badge-green">새로 ${s.add}건</span>` : ""}${s.upd ? `<span class="badge badge-amber">조치 바뀜 ${s.upd}건</span>` : ""}${s.same ? `<span class="badge badge-gray">이미 있음 ${s.same}건</span>` : ""}</label>
          ${s.add ? `<p class="ur-ims">사진 ${s.pics}장${s.chk ? " · 확인 필요 " + s.chk + "건" : ""}</p>` : ""}</li>`).join("")}</ul>
      ${upds.length ? `<details class="ur-imx" open><summary>${plan.patrol ? "개선 결과가 들어온 기록 " + upds.length + "건 — 개선조치(1차 조치 · 개선 후 사진)를 파일 내용으로 갱신" : "조치 결과가 바뀐 기록 " + upds.length + "건 — 고르면 파일 내용으로 바꿈"}</summary><ul class="skc-iml">${upds.map(it => `<li><label><input type="checkbox" data-skcup="${esc(it.key)}"${plan.patrol ? " checked" : ""}> ${esc(dot4(it.x.date))} ${esc(it.x.who)} · ${esc(clip(it.x.text, 40))}</label></li>`).join("")}</ul></details>` : ""}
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
        /* 원본 엑셀도 그 점검에 보관(못 올리면 기록만) */
        let src = null;
        if (file && window.SemisSync && SemisSync.uploadFile) { pt.textContent = "원본 엑셀 보관 중…"; try { src = await SemisSync.uploadFile(file, FOLDER); } catch (e) { src = null; } }
        const res = await applyImport(plan, pick, get, imgUpload, (n, t) => { pt.textContent = "사진 올리는 중 " + n + " / " + t; pi.style.width = (n / Math.max(1, t) * 100).toFixed(1) + "%"; }, src);
        SeMIS.save();
        closeModal();
        const last = plan.items.filter(it => pick.has(it.ym)).map(it => it.ym).sort().pop();
        if (last) { yearF = last.slice(0, 4); monF = last.slice(5, 7); stF = ""; kindF = ""; q = ""; }
        const msg = "가져왔습니다 — 새로 " + res.added.length + "건" + (res.changed ? " · 조치 바뀜 " + res.changed + "건" : "") + " · 사진 " + res.photos + "장" + (res.fail ? " (못 올린 사진 " + res.fail + "장)" : "");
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
  const toList = () => { const l = document.getElementById("skc-listcard"); if (l && l.scrollIntoView) l.scrollIntoView({ block: "start", behavior: "smooth" }); };
  function wire(root) {
    $$("[data-skr]", root).forEach(el => el.onclick = (e) => { if (e.target.closest("[data-skcimg]")) return; view(el.dataset.skr); });
    $$("[data-skcimg]", root).forEach(b => b.onclick = (e) => { e.stopPropagation(); const [a, k, i] = b.dataset.skcimg.split("|"); openCompare(a, k, i); });
    $$("[data-skccal]", root).forEach(b => b.onclick = (e) => { e.stopPropagation(); if (window.SemisCalendar && SemisCalendar.reveal) SemisCalendar.reveal({ start: b.dataset.skccal }); SeMIS.navigate("schedule"); });
    $$("[data-skcwk]", root).forEach(b => b.onclick = (e) => { e.stopPropagation(); if (W() && W().setWeek) W().setWeek(b.dataset.skcwk); SeMIS.navigate("weekly"); });
    $$("[data-skcsrc]", root).forEach(b => b.onclick = (e) => { e.stopPropagation(); const [d, i] = b.dataset.skcsrc.split("|"); openSrc(groupSrc(list().filter(r => r.date === d)), i); });
    $$("[data-skcy]", root).forEach(b => b.onclick = () => { yearF = b.dataset.skcy; monF = null; kindF = ""; ensureState(); soft("all"); });
    $$("[data-skcm]", root).forEach(b => b.onclick = () => { monF = b.dataset.skcm; soft(kindF ? "dash" : "list"); });   // 유형을 고른 채면 분포 표의 고른 칸도 따라간다
    $$("[data-skcs]", root).forEach(b => b.onclick = () => { stF = b.dataset.skcs; soft("list"); });
    $$("[data-skckind]", root).forEach(b => b.onclick = () => {
      kindF = kindF === b.dataset.skckind ? "" : b.dataset.skckind;
      if (kindF) monF = "";
      soft("dash");
      if (kindF && b.closest("#skc-dash")) toList();
    });
    /* 그래프에서 고르기 — 누른 숫자와 내역 건수가 같도록 상태 · 검색 거르기는 푼다 */
    $$("[data-skctm]", root).forEach(b => b.onclick = () => { monF = b.dataset.skctm; kindF = ""; stF = ""; q = ""; soft("dash"); toList(); });
    $$("[data-skccell]", root).forEach(b => b.onclick = () => {
      const [k, m] = b.dataset.skccell.split("|"), off = kindF === k && monF === m;
      kindF = off ? "" : k; monF = m; stF = ""; q = "";
      soft("dash");
      if (!off) toList();
    });
    $$("[data-skcopen]", root).forEach(b => b.onclick = () => view(b.dataset.skcopen));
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
    if (part !== "list") {
      swap("#skc-dash", dashHTML());
      const tt = document.querySelector(".sd-tt"); if (tt) tt.hidden = true;   // 바꿔 끼운 막대의 말풍선이 떠 있지 않게
    }
    swap("#skc-listcard", listCardHTML());
    wire(root);
    if (part === "all" && SeMIS.renderNav) SeMIS.renderNav();   // 메뉴 배지(진행 중)
  }
  function render(root) {
    ensureState();
    const canW = SeMIS.canEdit();
    root.innerHTML = ui.head({ title: TITLE, actions: (canW ? `<button type="button" class="btn btn-primary btn-sm" id="skc-add">${icon("plus", 16)}<span>점검 등록</span></button>` : "")
        + `<button type="button" class="btn btn-ghost btn-sm" id="skc-rep">${icon("doc", 16)}<span>보고서</span></button>`
        + `<button type="button" class="btn btn-ghost btn-sm" id="skc-xls">${icon("down", 16)}<span>엑셀 내려받기</span></button>`
        + (canW ? `<button type="button" class="btn btn-ghost btn-sm ph-rare" id="skc-imp">${icon("up", 16)}<span>엑셀 가져오기</span></button>` : "") })
      + statsHTML()
      + (canW ? `<p class="skc-tip">${icon("up", 16)}<span><b>순회점검 결과표 엑셀</b>을 이 화면에 끌어 놓거나 접수 카운터 · 아르고에 올리면 사진과 함께 자동으로 들어갑니다. 개선을 마친 같은 파일을 다시 올리면 <b>개선조치만</b> 갱신되고, 올린 엑셀은 그 점검일 줄에서 순서대로 열어 볼 수 있습니다.</span></p>` : "")
      + dashHTML() + listCardHTML();
    if (canW && !root._skcDrop) {
      root._skcDrop = true;
      const mine = (ev) => SeMIS.currentRoute() === MOD && SeMIS.canEdit() && !!ev.dataTransfer && Array.from(ev.dataTransfer.types || []).indexOf("Files") >= 0 && (() => { const ov = document.getElementById("modal-overlay"); return !ov || ov.classList.contains("hidden"); })();
      root.addEventListener("dragover", (ev) => { if (!mine(ev) || livePhoto()) return; ev.preventDefault(); root.classList.add("skc-drag"); clearTimeout(root._skcDT); root._skcDT = setTimeout(() => root.classList.remove("skc-drag"), 400); });
      root.addEventListener("drop", (ev) => {
        root.classList.remove("skc-drag");
        if (!mine(ev) || livePhoto()) return;
        const fs = Array.from(ev.dataTransfer.files || []);
        const x = fs.find(f => /\.xls[xm]$/i.test(f.name || ""));
        if (!x || fs.length > 1) return;          // 엑셀 한 개만 이 화면이 받고, 그 밖은 접수 카운터로
        ev.preventDefault();
        importFile(x);
      });
    }
    const ad = $("#skc-add", root); if (ad) ad.onclick = () => form("");
    $("#skc-rep", root).onclick = () => reportForm("pdf");
    $("#skc-xls", root).onclick = () => reportForm("xlsx");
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
  /* ── 접수 카운터 · 아르고 '파일 반영'(window.SemisImporters) — 화면의 엑셀 가져오기와 같은 판독 · 같은 규칙, 확인 없이 고를 것을 정함:
     새 지적은 모두 등록(사진 포함) · 같은 점검의 개선 결과 파일은 개선조치만 갱신(순회점검 결과표 — 빈 칸은 지우지 않음) ·
     원본 엑셀은 그 점검 기록들에 올린 순서대로 보관(같은 파일은 한 번). 연간 원본(월 시트) 양식은 조치가 바뀐 줄을 덮어쓰지 않고 알림만 ── */
  async function planFile(file) {
    if (!file || !/\.xls[xm]$/i.test(String(file.name || ""))) return { error: "엑셀(.xlsx) 파일이 아닙니다." };
    const u8 = new Uint8Array(await file.arrayBuffer());
    let entries;
    try { entries = await SemisHwpx.unzip(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength)); } catch (e) { return { error: "엑셀 파일을 읽지 못했습니다." }; }
    const book = await readBook(entries);
    if (book.error) return { error: "안전점검 진행결과 양식(점검일 · 점검내용 또는 순회점검 결과표 머리줄)이 아닙니다." };
    book.file = file.name;
    book.h = await hashOf(u8);
    const plan = planImport(book);
    const pick = new Set(plan.months);
    if (plan.patrol) plan.items.forEach(it => { if (it.state === "upd") pick.add("upd:" + it.key); });
    const its = plan.items.filter(it => it.state === "new" || (it.state === "upd" && pick.has("upd:" + it.key)) || it.link);
    const add = plan.items.filter(it => it.state === "new"), upd = plan.items.filter(it => it.state === "upd" && pick.has("upd:" + it.key));
    const skip = plan.items.filter(it => it.state === "upd" && !pick.has("upd:" + it.key));
    const link = plan.items.filter(it => it.link && it.state !== "upd");
    const ymL = (ym) => ym.slice(0, 4) + "년 " + Number(ym.slice(5)) + "월";
    const st = (r) => { const x = r && r.r1; return x ? ST[x.st].label + (x.date ? " " + dot(x.date) : "") : "조치 전"; };
    const lines = []
      .concat(add.length ? ["새 지적 " + add.length + "건 등록 — " + Array.from(new Set(add.map(it => dot4(it.x.date)))).join(" · ") + " · 사진 " + add.reduce((n, it) => n + it.nPic, 0) + "장"] : [])
      .concat(add.slice(0, 8).map(it => "  + " + clip(it.x.text, 60) + " (" + st(it.rec) + ")"))
      .concat(upd.length ? ["개선조치 갱신 " + upd.length + "건"] : [])
      .concat(upd.slice(0, 12).map(it => "  ↻ " + dot(it.x.date) + " " + clip(it.x.text, 44) + " → " + st(it.rec) + (it.rec.r1 && it.rec.r1.note ? " · " + clip(it.rec.r1.note, 30) : "") + (it.x.pic.r1.length ? " · 개선 후 사진 " + it.x.pic.r1.length + "장" : "")))
      .concat(link.length ? ["원본 엑셀만 연결 " + link.length + "건(내용 같음)"] : [])
      .concat(skip.length ? ["조치가 다른 기록 " + skip.length + "건은 덮어쓰지 않음 — 바꾸려면 안전점검 진행결과 화면 '엑셀 가져오기'에서 고르세요"] : [])
      .concat(plan.items.length - its.length - skip.length > 0 ? ["이미 같은 기록 " + (plan.items.length - its.length - skip.length) + "건"] : []);
    const chk = add.filter(it => it.rec.chk).length;
    if (chk) lines.push("확인 필요 " + chk + "건 — " + add.filter(it => it.rec.chk).map(it => it.rec.why).slice(0, 2).join(" / "));
    return { n: its.length, lines, plan, pick, entries, summary: { months: plan.months.map(ymL), add: add.length, upd: upd.length, link: link.length, skip: skip.length, patrol: plan.patrol } };
  }
  (window.SemisImporters = window.SemisImporters || []).push({
    id: MOD, label: TITLE + "(안전점검 · 순회점검 결과표)", route: MOD, mod: MOD, min: 3, keys: [KEY], folder: FOLDER, noun: "건",
    note: "새 지적은 사진과 함께 등록하고, 같은 점검의 개선 결과 파일은 개선조치(1차 조치 · 개선 후 사진)만 갱신합니다. 원본 엑셀은 그 점검에 보관됩니다.",
    can: (name) => /\.xls[xm]$/i.test(String(name || "")),
    plan: (file) => planFile(file),
    async apply(p, up) {
      const get = (n) => p.entries.find(e => e.name === n);
      const res = await applyImport(p.plan, p.pick, get, imgUpload, null, up && up.url ? up : null);
      if (!res.added.length && !res.updated.length) return { error: "반영할 것이 없습니다(그 사이 반영되었을 수 있음)." };
      const last = p.plan.items.map(it => it.ym).sort().pop();
      if (last) { yearF = last.slice(0, 4); monF = last.slice(5, 7); stF = ""; kindF = ""; q = ""; }
      const head = [res.added.length ? "새 지적 " + res.added.length + "건" : "", res.changed ? "개선조치 갱신 " + res.changed + "건" : "", res.linked ? "원본 연결 " + res.linked + "건" : ""].filter(Boolean).join(" · ");
      return { label: head + (res.photos ? " · 사진 " + res.photos + "장" : ""), lines: p.lines.concat(res.fail ? ["못 올린 사진 " + res.fail + "장"] : []).concat(up && up.url ? ["원본 보관: " + (up.name || "")] : []),
        go: [{ label: TITLE, route: MOD }], result: { added: res.added.length, improved: res.changed, linked: res.linked, photos: res.photos, photo_fail: res.fail }, log: "safe-check " + head };
    }
  });
  /* 일정관리 칩 — 일정 데이터에 저장하지 않고 그릴 때 만든다(점검일 = 지적 · 개선 완료일 = 완료). 바로 가기 = 이 화면의 그 달 */
  function calItems(from, to) {
    const by = new Map();
    const add = (d, k, r) => { if (!isISO(d) || d < from || d > to) return; const key = d + "|" + k; if (!by.has(key)) by.set(key, []); by.get(key).push(r); };
    list().forEach(r => { if (!r || !isISO(r.date)) return; add(r.date, "f", r); const dd = doneDate(r); if (isISO(dd) && dd !== r.date) add(dd, "d", r); });
    const opener = (d) => () => { yearF = d.slice(0, 4); monF = d.slice(5, 7); stF = ""; kindF = ""; q = ""; SeMIS.navigate(MOD); };
    return Array.from(by.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([key, rs]) => {
      const [d, k] = key.split("|");
      if (k === "f") {
        const n = rs.length, dn = rs.filter(isDone).length, w = Array.from(new Set(rs.map(r => norm(r.who)).filter(Boolean)));
        return { ik: "skc:" + d, start: d, end: d, title: "[안전점검] 지적 " + n + "건", color: "red", done: n > 0 && dn === n,
          sub: "개선 완료 " + dn + "/" + n + (w.length ? " · 점검자 " + w.join(", ") : ""), go: [{ lb: TITLE + "에서 열기", ico: "external", run: opener(d) }] };
      }
      const ds = Array.from(new Set(rs.map(r => r.date))).sort();
      return { ik: "skcd:" + d, start: d, end: d, title: "[안전점검] 개선 완료 " + rs.length + "건", color: "green", done: false,
        sub: ds.map(dot).join(", ") + " 점검 지적분", go: [{ lb: TITLE + "에서 열기", ico: "external", run: opener(ds[ds.length - 1]) }] };
    });
  }
  window.SemisDeep = window.SemisDeep || {};
  window.SemisDeep[MOD] = () => { stF = ""; kindF = ""; q = ""; yearF = null; monF = null; };
  window.SemisSafeCheck = {
    KINDS, CATS, MAXP, autoKind, kindOf, stageOf, final, isDone, doneDate, leadDays, agg, monthly, parseResult, recKey,
    readBook, planImport, planFile, importSummary, applyImport, importModal, srcOf, toRec, reportHTML, period: periodOf, reportForm, imgInfo, xlSheets, xlsxFile, xlName, stats, uploadPhoto, form, view, openCompare, closeCompare: cmpClose, todayData, todaySub, calItems,
    setToday(t) { fixedToday = isISO(t) ? t : ""; },
    setState(o) { o = o || {}; if (o.yearF !== undefined) yearF = o.yearF; if (o.monF !== undefined) monF = o.monF; if (o.stF !== undefined) stF = o.stF; if (o.kindF !== undefined) kindF = o.kindF; if (o.q !== undefined) q = o.q; },
    get state() { return { yearF, monF, stF, kindF, q }; }
  };
})();
