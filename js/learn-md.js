/* 교육 전파 요약 글 → 안전한 HTML(관리 화면 미리보기 · 학습 화면 · 기록부 인쇄 공통).
   쓸 수 있는 것: "## 소제목", "### 작은 제목", "- 목록", "1. 번호 목록", 빈 줄 = 문단, **굵게**,
   표("| 칸 | 칸 |" 줄 — 둘째 줄이 "|---|---|" 면 첫 줄이 머리), 흐름("[접수] -> [확인] -> [보고]" 한 줄),
   글자색("{빨강:글}" · 파랑 · 초록 · 주황 — 정해 둔 class 만, 색 값은 CSS). 글자는 모두 이스케이프한다.
   TXT(붙여 넣은 글 그대로) — 줄 모양(줄바꿈 · 띄어쓰기 · 줄 앞 기호 · 표 · 흐름)은 글자 그대로, 굵게 · 글자색만 서식으로.
   저장 글 맨 앞의 보이지 않는 표시(TXT)로 가른다. 학습 화면은 서버에서 본문 글만 받으므로
   방식을 글 안에 둔다(표시를 모르는 화면에는 보이지 않고 서식 글로 읽힌다).
   본문 사진(v1.149) — "[사진 1]" 한 줄. 그림은 부르는 화면이 html(글, { pic: (번호) => HTML }) 로 준다(없는 번호면 글자 그대로).
   이어진 줄은 한 묶음(.md-pics)으로 나란히. MD · TXT 모두 */
"use strict";

(function (root) {
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const COLORS = { "빨강": "r", "파랑": "b", "초록": "g", "주황": "o" };
  const COLOR_RE = /\{(빨강|파랑|초록|주황):([^{}\n]{1,300})\}/g;
  const inline = (s) => esc(s).replace(/\*\*([^*\n]{1,200})\*\*/g, "<strong>$1</strong>")
    .replace(COLOR_RE, (_, c, t) => '<span class="mdc mdc-' + COLORS[c] + '">' + t + "</span>");
  const TXT = "\u2063\u2063\n";
  const str = (s) => String(s == null ? "" : s);
  const isTxt = (s) => str(s).indexOf(TXT) === 0;
  const unTxt = (s) => (isTxt(s) ? str(s).slice(TXT.length) : str(s));
  /* 편집 방식 + 편집 칸 글 → 저장 글(빈 글은 표시 없이 빈 글) */
  const pack = (fmt, text) => (fmt === "txt" && str(text).trim() ? TXT + str(text) : str(text));
  /* 본문 사진 줄 */
  const PIC_LINE = /^[ \t]*\[사진 (\d{1,2})\][ \t]*$/;
  const picMark = (n) => "[사진 " + n + "]";
  const picHtml = (ln, o) => { const m = o && o.pic ? PIC_LINE.exec(ln) : null; return (m && o.pic(Number(m[1]))) || ""; };
  /* 글에 나온 사진 번호(처음 나온 순서, 겹치지 않게) */
  function picsIn(text) {
    const out = [];
    str(text).replace(/\r\n?/g, "\n").split("\n").forEach(ln => { const m = PIC_LINE.exec(ln), n = m ? Number(m[1]) : 0; if (m && out.indexOf(n) < 0) out.push(n); });
    return out;
  }
  /* 사진 줄을 바꾸거나(fn(번호) → 새 번호) 뺀다(null) */
  const mapPics = (text, fn) => str(text).split("\n").map(ln => { const m = PIC_LINE.exec(ln.replace(/\r$/, "")); if (!m) return ln; const v = fn(Number(m[1])); return v == null ? null : picMark(v); }).filter(x => x !== null).join("\n");
  const noPics = (text) => mapPics(text, () => null);
  function txtPics(text, o) {
    const out = []; let buf = [], pics = [];
    const flushT = () => { if (buf.length) { out.push(txtHtml(buf.join("\n"))); buf = []; } };
    const flushP = () => { if (pics.length) { out.push('<div class="md-pics">' + pics.join("") + "</div>"); pics = []; } };
    str(text).replace(/\r\n?/g, "\n").split("\n").forEach(ln => { const h = picHtml(ln, o); if (h) { flushT(); pics.push(h); } else { flushP(); buf.push(ln); } });
    flushT(); flushP();
    return out.join("");
  }
  function txtHtml(text) {
    const t = str(text).replace(/\r\n?/g, "\n").replace(/^(?:[ \t]*\n)+/, "").replace(/\s+$/, "");
    return t ? '<div class="md-txt">' + inline(t) + "</div>" : "";
  }
  function html(text, o) {
    if (isTxt(text)) return txtPics(unTxt(text), o);
    const lines = String(text == null ? "" : text).replace(/\r\n?/g, "\n").split("\n");
    const out = [];
    let list = "", para = [], tbl = [], pics = [];
    const cells = (ln) => ln.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(c => c.trim());
    const flushTbl = () => {
      if (!tbl.length) return;
      const sep = (r) => r.every(c => /^:?-{2,}:?$/.test(c));
      const head = tbl.length > 1 && sep(tbl[1]) ? tbl[0] : null;
      const rows = tbl.filter((r, i) => !sep(r) && !(head && i === 0)).slice(0, 30);
      const n = Math.min(6, Math.max.apply(null, tbl.map(r => r.length)));
      const tr = (r, t) => "<tr>" + Array.from({ length: n }, (_, i) => "<" + t + ">" + inline(r[i] || "") + "</" + t + ">").join("") + "</tr>";
      out.push("<table>" + (head ? "<thead>" + tr(head, "th") + "</thead>" : "") + "<tbody>" + rows.map(r => tr(r, "td")).join("") + "</tbody></table>");
      tbl = [];
    };
    const flushPara = () => { if (para.length) { out.push("<p>" + para.map(inline).join("<br>") + "</p>"); para = []; } };
    const closeList = () => { if (list) { out.push("</" + list + ">"); list = ""; } };
    const flushPics = () => { if (pics.length) { out.push('<div class="md-pics">' + pics.join("") + "</div>"); pics = []; } };
    lines.forEach((raw) => {
      const ln = raw.replace(/\s+$/, "");
      let m;
      const ph = picHtml(ln, o);
      if (ph) { flushTbl(); flushPara(); closeList(); pics.push(ph); return; }
      flushPics();
      if (/^\s*\|.*\|\s*$/.test(ln)) { flushPara(); closeList(); tbl.push(cells(ln)); return; }
      flushTbl();
      if (!ln.trim()) { flushPara(); closeList(); return; }
      if (/^\s*\[[^\]\n]{1,40}\](\s*(->|→)\s*\[[^\]\n]{1,40}\]){1,7}\s*$/.test(ln)) {
        flushPara(); closeList();
        out.push('<div class="md-flow">' + ln.split(/\s*(?:->|→)\s*/).map(x => "<span>" + inline(x.trim().replace(/^\[|\]$/g, "")) + "</span>").join("<i>→</i>") + "</div>");
        return;
      }
      if ((m = /^\s*#{2}\s+(.+)$/.exec(ln)) && !/^\s*###/.test(ln)) { flushPara(); closeList(); out.push("<h3>" + inline(m[1]) + "</h3>"); return; }
      if ((m = /^\s*#{3,}\s+(.+)$/.exec(ln))) { flushPara(); closeList(); out.push("<h4>" + inline(m[1]) + "</h4>"); return; }
      if ((m = /^\s*(?:[-*•·]|[○●■□▪◦])\s+(.+)$/.exec(ln))) {
        flushPara();
        if (list !== "ul") { closeList(); out.push("<ul>"); list = "ul"; }
        out.push("<li>" + inline(m[1]) + "</li>"); return;
      }
      if ((m = /^\s*\d{1,2}[.)]\s+(.+)$/.exec(ln))) {
        flushPara();
        if (list !== "ol") { closeList(); out.push("<ol>"); list = "ol"; }
        out.push("<li>" + inline(m[1]) + "</li>"); return;
      }
      closeList();
      para.push(ln.trim());
    });
    flushTbl(); flushPara(); closeList(); flushPics();
    return out.join("");
  }
  /* 글자 수(요약 길이 안내 · 읽는 시간 계산) — 표시 기호 제외 */
  const plain = (text) => plainOf(isTxt(text) ? TXT + noPics(unTxt(text)) : noPics(text));
  const plainOf = (text) => isTxt(text) ? unTxt(text).replace(COLOR_RE, "$2").replace(/\*\*([^*\n]{1,200})\*\*/g, "$1") : String(text == null ? "" : text).replace(COLOR_RE, "$2").replace(/^\s*(#{2,}|[-*•·]|\d{1,2}[.)])\s+/gm, "").replace(/\*\*/g, "").replace(/^\s*\|[\s:|-]+\|\s*$/gm, "").replace(/[|\[\]]/g, " ");
  /* 읽는 데 드는 시간(초) — 한글 업무 글 분당 약 450자, 짧아도 20초 */
  const readSec = (text) => Math.max(20, Math.round(plain(text).replace(/\s+/g, "").length / 7.5));
  root.SemisLearnMd = { html, plain, readSec, esc, COLORS: Object.keys(COLORS), COLOR_RE, TXT, isTxt, unTxt, pack, picMark, picsIn, mapPics, noPics };
})(typeof window !== "undefined" ? window : this);
