/* 원본 양식 채우기 — 제출 원본이 엑셀(XLSX · XLSM) · 한글(HWPX) · 워드(DOCX)면 그 파일에 값만 넣어 새 파일로 만든다.
   원본의 글 · 병합 · 테두리 · 그림 · 인쇄 설정은 건드리지 않는다. 파일은 브라우저 안에서만 다루고 밖으로 보내지 않는다.
   칸 주소(ref): 엑셀 "시트번호!E4", 표 문서 "표번호:행:열". 양식 문구는 민감할 수 있어 코드에 두지 않는다(공용 DB · 비공개 버킷에만). */
"use strict";

(() => {
  const H = window.SemisHwpx, P = window.SemisPreview;
  if (!H || !P) return;
  const { esc, xml, ln, kids, kid, byTag, at, num, f2 } = P._h;
  const enc = (s) => new TextEncoder().encode(s);
  const fail = (code) => Object.assign(new Error(code), { code });
  const extOf = (s) => { const m = /\.([A-Za-z0-9]{1,5})$/.exec(String(s || "").trim()); return m ? m[1].toLowerCase() : ""; };
  const EXT = { xlsx: "엑셀", xlsm: "엑셀", hwpx: "한글", docx: "워드" };
  const NSM = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const NSW = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const clean = (s) => String(s == null ? "" : s).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
  const one = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const colIdx = (s) => { let n = 0; for (const ch of s) n = n * 26 + ch.charCodeAt(0) - 64; return n; };
  const colName = P.colName;
  const parseA1 = (s) => { const m = /^\$?([A-Z]{1,3})\$?(\d+)$/.exec(String(s || "").toUpperCase()); return m ? { c: colIdx(m[1]), r: Number(m[2]) } : null; };

  /* ── 열기 ── */
  async function open(name, u8) {
    const ext = extOf(name);
    if (u8.length > 3 && u8[0] === 0xD0 && u8[1] === 0xCF) throw fail("old");       // 옛 이진 형식(.xls · .hwp · .doc) · 암호 문서
    if (["xls", "hwp", "doc"].indexOf(ext) >= 0) throw fail("old");
    if (!EXT[ext] || u8[0] !== 0x50 || u8[1] !== 0x4B) throw fail("kind");
    const entries = await H.unzip(u8);
    const get = (n) => entries.find(x => x.name === n);
    if (get("xl/workbook.xml")) return openXlsx(ext, entries, get);
    if (get("word/document.xml")) { const doc = xml(get("word/document.xml").data); return { kind: "docx", ext, entries, doc, tables: docxTables(doc) }; }
    if (get("Contents/section0.xml")) { const pkg = await H.open(u8); return { kind: "hwpx", ext, entries, pkg, tables: hwpxTables(pkg) }; }
    throw fail("kind");
  }

  /* ── 엑셀 ── */
  function openXlsx(ext, entries, get) {
    const rels = {};
    const rx = get("xl/_rels/workbook.xml.rels");
    if (rx) byTag(xml(rx.data), "Relationship").forEach(r => { rels[at(r, "Id")] = at(r, "Target") || ""; });
    const wd = xml(get("xl/workbook.xml").data);
    const ss = get("xl/sharedStrings.xml");
    const tOf = (el) => byTag(el, "t").filter(t => ln(t.parentNode) !== "rPh").map(t => t.textContent).join("");
    const strs = ss ? byTag(xml(ss.data), "si").map(tOf) : [];
    const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const sheets = byTag(wd, "sheet").map((s, i) => {
      const tg = rels[s.getAttribute("r:id") || s.getAttributeNS(R, "id")] || "";
      return { i, name: at(s, "name") || "", hidden: /hidden/i.test(at(s, "state") || ""), path: tg[0] === "/" ? tg.slice(1) : "xl/" + tg.replace(/^\.\//, "") };
    }).filter(s => !s.hidden && get(s.path));
    sheets.forEach(s => {
      s.doc = xml(get(s.path).data);
      s.merge = {}; s.cells = {}; s.colW = {}; s.rowH = {};
      const fp = byTag(s.doc, "sheetFormatPr")[0];
      s.defW = num(at(fp, "defaultColWidth"), 8.71); s.defH = num(at(fp, "defaultRowHeight"), 15);
      byTag(s.doc, "col").forEach(c => { for (let k = num(at(c, "min"), 1); k <= Math.min(300, num(at(c, "max"), 0)); k++) if (at(c, "width")) s.colW[k] = num(at(c, "width"), s.defW); });
      byTag(s.doc, "mergeCell").forEach(m => { const [a, b] = String(at(m, "ref")).split(":").map(parseA1); if (a && b) s.merge[a.r + ":" + a.c] = { rs: b.r - a.r + 1, cs: b.c - a.c + 1 }; });
      byTag(s.doc, "row").forEach(row => {
        if (at(row, "ht")) s.rowH[at(row, "r")] = num(at(row, "ht"), s.defH);
        kids(row, "c").forEach(c => { const p = parseA1(at(c, "r")); if (p) s.cells[p.r + ":" + p.c] = c; });
      });
    });
    const stx = get("xl/styles.xml");
    return { kind: "xlsx", ext, entries, sheets, strs, styles: stx ? xml(stx.data) : null, wrapOf: {} };
  }
  function xlText(pkg, c) {
    if (!c) return "";
    const t = at(c, "t"), v = kid(c, "v"), is = kid(c, "is");
    if (t === "inlineStr") return is ? byTag(is, "t").map(x => x.textContent).join("") : "";
    if (!v) return "";
    return t === "s" ? pkg.strs[Number(v.textContent)] || "" : v.textContent;
  }
  function xlGrid(pkg, s) {
    const cov = new Set();
    Object.keys(s.merge).forEach(k => { const [r, c] = k.split(":").map(Number), m = s.merge[k]; for (let i = 0; i < m.rs; i++) for (let j = 0; j < m.cs; j++) if (i || j) cov.add((r + i) + ":" + (c + j)); });
    return Object.keys(s.cells).filter(k => !cov.has(k)).map(k => {
      const [r, c] = k.split(":").map(Number), m = s.merge[k] || { rs: 1, cs: 1 };
      return { r, c, rs: m.rs, cs: m.cs, merged: m.rs * m.cs > 1, h: s.rowH[r] || s.defH, text: xlText(pkg, s.cells[k]), ref: s.i + "!" + colName(c) + r };
    });
  }
  /* 줄바꿈 모양 — 원래 모양(xf)을 복제해 wrapText 만 켠다. top: 세로 맞춤이 없는 넓은 칸은 위부터 */
  function wrapStyle(pkg, sIdx, top, size) {
    const key = sIdx + (top ? "t" : "") + (size || "");
    if (pkg.wrapOf[key] != null) return pkg.wrapOf[key];
    const box = pkg.styles && byTag(pkg.styles, "cellXfs")[0];
    const xfs = kids(box, "xf"), src = xfs[sIdx] || xfs[0];
    if (!src) return sIdx;
    const x = src.cloneNode(true), doc = pkg.styles;
    let al = kid(x, "alignment");
    if (!al) { al = doc.createElementNS(NSM, "alignment"); x.insertBefore(al, x.firstChild); }
    al.setAttribute("wrapText", "1"); al.removeAttribute("shrinkToFit");
    if (top && !at(al, "vertical")) al.setAttribute("vertical", "top");
    x.setAttribute("applyAlignment", "1");
    if (size) {
      const fonts = byTag(doc, "fonts")[0], fs = kids(fonts, "font"), f0 = fs[num(at(src, "fontId"), 0)];
      if (f0) {
        const f = f0.cloneNode(true); let z = kid(f, "sz");
        if (!z) { z = doc.createElementNS(NSM, "sz"); f.appendChild(z); }
        z.setAttribute("val", String(size)); fonts.appendChild(f); fonts.setAttribute("count", String(fs.length + 1));
        x.setAttribute("fontId", String(fs.length)); x.setAttribute("applyFont", "1");
      }
    }
    box.appendChild(x);
    box.setAttribute("count", String(xfs.length + 1));
    pkg.stylesDirty = true;
    return (pkg.wrapOf[key] = xfs.length);
  }
  const fontSize = (pkg, sIdx) => {
    const xf = pkg.styles && kids(byTag(pkg.styles, "cellXfs")[0], "xf")[sIdx], fs = pkg.styles && kids(byTag(pkg.styles, "fonts")[0], "font");
    const f = xf && fs && fs[num(at(xf, "fontId"), 0)];
    return num(at(kid(f, "sz"), "val"), 11);
  };
  /* 글이 칸을 넘치면 글자 크기를 줄인다(7pt 까지) — 엑셀은 병합 칸의 행 높이를 스스로 늘리지 않는다 */
  function fitSize(pkg, s, r, c, text, pt) {
    const m = s.merge[r + ":" + c] || { rs: 1, cs: 1 };
    let w = 0, h = 0;
    for (let k = 0; k < m.cs; k++) w += s.colW[c + k] != null ? s.colW[c + k] : s.defW;
    for (let k = 0; k < m.rs; k++) h += s.rowH[r + k] || s.defH;
    const wide = (x) => Array.from(x).reduce((n, ch) => n + (ch.charCodeAt(0) > 0x2e7f || /[■□]/.test(ch) ? 1 : 0.55), 0);
    const fits = (z) => text.split("\n").reduce((n, x) => n + Math.max(1, Math.ceil(wide(x) * z / Math.max(1, (w * 7 - 4) * 0.75))), 0) * z * 1.3 <= h + 2;
    if (fits(pt)) return 0;
    for (let z = Math.floor(pt) - 1; z > 7; z--) if (fits(z)) return z;
    return 7;
  }
  function xlSet(pkg, ref, text) {
    const m = /^(\d+)!([A-Z]+)(\d+)$/.exec(ref); if (!m) return;
    const s = pkg.sheets.find(x => x.i === Number(m[1])); if (!s) return;
    const r = Number(m[3]), ci = colIdx(m[2]), doc = s.doc;
    let c = s.cells[r + ":" + ci];
    if (!c) {
      const sd = byTag(doc, "sheetData")[0];
      let row = kids(sd, "row").find(x => Number(at(x, "r")) === r);
      if (!row) { row = doc.createElementNS(NSM, "row"); row.setAttribute("r", String(r)); sd.insertBefore(row, kids(sd, "row").find(x => Number(at(x, "r")) > r) || null); }
      c = doc.createElementNS(NSM, "c"); c.setAttribute("r", m[2] + r);
      row.insertBefore(c, kids(row, "c").find(x => { const p = parseA1(at(x, "r")); return p && p.c > ci; }) || null);
      s.cells[r + ":" + ci] = c;
    }
    const s0 = num(at(c, "s"), 0), g = s.merge[r + ":" + ci] || { rs: 1, cs: 1 };
    let h = 0; for (let k = 0; k < g.rs; k++) h += s.rowH[r + k] || s.defH;
    const xf = pkg.styles && kids(byTag(pkg.styles, "cellXfs")[0], "xf")[s0];
    const spill = g.rs * g.cs === 1 && text.indexOf("\n") < 0 && !/^(1|true)$/i.test(at(kid(xf, "alignment"), "wrapText") || "");      // 옆 빈칸으로 이어지는 한 줄 글은 모양을 그대로 둔다
    const size = spill ? 0 : fitSize(pkg, s, r, ci, text, fontSize(pkg, s0));
    if (!spill) c.setAttribute("s", String(wrapStyle(pkg, s0, h >= 50 && !/[■□]/.test(text), size)));
    Array.from(c.childNodes).forEach(n => c.removeChild(n));
    c.setAttribute("t", "inlineStr");
    const is = doc.createElementNS(NSM, "is"), t = doc.createElementNS(NSM, "t");
    t.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
    t.appendChild(doc.createTextNode(text)); is.appendChild(t); c.appendChild(is);
    s.dirty = true;
  }

  /* ── 표 문서(워드 · 한글) → 표마다 [{ r, c, rs, cs, text, ref, el }] ── */
  function docxTables(doc) {
    return byTag(doc, "tbl").map((tbl, ti) => {
      const out = [], open = {};
      kids(tbl, "tr").forEach((tr, r) => {
        let c = num(at(kid(kid(tr, "trPr"), "gridBefore"), "w:val"), 0);
        kids(tr, "tc").forEach(tc => {
          const pr = kid(tc, "tcPr"), cs = num(at(kid(pr, "gridSpan"), "w:val"), 1), vm = kid(pr, "vMerge");
          if (vm && at(vm, "w:val") !== "restart") { if (open[c]) open[c].rs++; }
          else {
            const x = { r, c, rs: 1, cs, el: tc, text: wText(tc), ref: ti + ":" + r + ":" + c };
            out.push(x); if (vm) open[c] = x; else delete open[c];
          }
          c += cs;
        });
      });
      return out;
    });
  }
  const wText = (tc) => kids(tc, "p").map(p => byTag(p, "*").map(n => ln(n) === "t" ? n.textContent : ln(n) === "br" ? "\n" : ln(n) === "tab" ? " " : "").join("")).join("\n");
  function wSet(tc, text) {
    const ps = kids(tc, "p"), p0 = ps[0], doc = tc.ownerDocument;
    if (!p0) return;
    const r0 = kids(p0, "r")[0], mark = kid(kid(p0, "pPr"), "rPr");
    let rPr = r0 && kid(r0, "rPr");
    if (!rPr && mark) { rPr = doc.createElementNS(NSW, "w:rPr"); kids(mark).forEach(n => { if (["ins", "del", "rPrChange"].indexOf(ln(n)) < 0) rPr.appendChild(n.cloneNode(true)); }); }
    rPr = rPr ? rPr.cloneNode(true) : null;
    ps.slice(1).forEach(p => tc.removeChild(p));
    kids(p0).forEach(n => { if (ln(n) !== "pPr") p0.removeChild(n); });
    const r = doc.createElementNS(NSW, "w:r");
    if (rPr) r.appendChild(rPr);
    text.split("\n").forEach((line, i) => {
      if (i) r.appendChild(doc.createElementNS(NSW, "w:br"));
      const t = doc.createElementNS(NSW, "w:t");
      t.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
      t.appendChild(doc.createTextNode(line)); r.appendChild(t);
    });
    p0.appendChild(r);
  }
  const hwpxTables = (pkg) => H.tables(pkg).map((t, ti) => H.cellsOf(t).map(tc => { const a = H.addr(tc); return { r: a.r, c: a.c, rs: a.rs, cs: a.cs, el: tc, text: H.cellText(tc), ref: ti + ":" + a.r + ":" + a.c }; }));

  const findCell = (pkg, ref) => { const t = pkg.tables[Number(ref.split(":")[0])]; return t ? t.find(x => x.ref === ref) || null : null; };
  /* 칸의 글(원본 또는 채운 뒤) */
  function text(pkg, ref) {
    if (pkg.kind === "xlsx") { const m = /^(\d+)!([A-Z]+)(\d+)$/.exec(ref), s = m && pkg.sheets.find(x => x.i === Number(m[1])); return s ? xlText(pkg, s.cells[m[3] + ":" + colIdx(m[2])]) : ""; }
    const x = findCell(pkg, ref); return x ? (pkg.kind === "docx" ? wText(x.el) : H.cellText(x.el)) : "";
  }
  function set(pkg, ref, v) {
    v = clean(v);
    if (pkg.kind === "xlsx") return xlSet(pkg, ref, v);
    const x = findCell(pkg, ref); if (!x) return;
    if (pkg.kind === "docx") wSet(x.el, v); else H.setCell(x.el, v);
  }

  /* ── 입력칸 찾기 ── */
  const TOK = "(?:YES|NO|N\\/A|NA|부적합|적합|이상\\s*없음|이상\\s*있음|양호|불량|해당\\s*없음|예|아니오|[OX○×])";
  const BOX = "[□☐■☑]?\\s*";
  const RE_PICK = new RegExp("^\\s*" + BOX + TOK + "(?:\\s*[\\/,·]?\\s*" + BOX + TOK + ")+\\s*$", "i");
  const RE_TOK = new RegExp("([□☐■☑]\\s*)?(" + TOK + ")", "gi");
  const RE_ONE = new RegExp("^(?:" + TOK + "|Y|N|미흡|이행|미이행)$", "i");
  const valOf = (t) => { const s = t.replace(/\s+/g, "").toUpperCase(); return /^(N\/A|NA|해당없음)$/.test(s) ? "na" : /^(YES|Y|적합|이상없음|양호|예|이행|O|○)$/.test(s) ? "ok" : "ng"; };
  const hollow = (s) => /^[\s□☐]*$/.test(s);                                  // 비었거나 네모만 있는 칸
  const RE_ANS = /^(답변|답변\(?answer\)?|점검결과|결과|확인결과|판정|이행여부|이행|확인|answer|result)$/i;
  const RE_NOTE = /^(비고|의견|특이사항|비고\(?remarks?\)?|remarks?)$/i;
  const tight = (s) => String(s || "").replace(/\s+/g, "");
  const RE_COLON = /[:：]\s*$/;
  const RE_NUM = /^\s*(?:[0-9]{1,3}(?:[-.][0-9]{1,3})*\s*[.)]?|[①-⑳]|[가-하]\s*[.)])\s*\S/;
  function headRole(s) {
    const k = tight(s).replace(/[()（）:：]/g, "").toLowerCase();
    if (/^(점검일시|점검일자|점검일|일자|일시|실시일|실시일자|작성일)(date)?$|^date$/.test(k)) return "date";
    if (/^(점검관|점검자|검사자|작성자|감독관|점검자성명)(auditor|inspector)?$|^(auditor|inspector)$/.test(k)) return "by";
    if (/^(수검자|수검자및기관|수검|피점검자|확인|확인자|입회자|지점명|지점|부서|소속|점검장소|장소|점검대상|업체명)(auditee)?$|^auditee$/.test(k)) return "etc";
    return "";
  }
  function detectGrid(cells, out) {
    const blank = (x) => !one(x.text);
    cells = cells.slice().sort((a, b) => a.r - b.r || a.c - b.c);
    if (!cells.length) return;
    const minC = Math.min.apply(null, cells.filter(x => !blank(x)).map(x => x.c).concat([1e9]));
    const maxC = Math.max.apply(null, cells.filter(x => !blank(x) || x.merged || !("merged" in x)).map(x => x.c + x.cs - 1));
    const at2 = (r, c) => cells.find(x => r >= x.r && r < x.r + x.rs && c >= x.c && c < x.c + x.cs);
    const used = new Set(), fs = [];
    const picks = cells.filter(x => RE_PICK.test(x.text) && (x.text.match(RE_TOK) || []).length > 1);
    const heads = cells.filter(x => RE_ANS.test(tight(x.text).replace(/[()]/g, m => m)) && !(at2(x.r, x.c + x.cs) && headRole(x.text) && blank(at2(x.r, x.c + x.cs))));
    const ans = heads.filter(x => cells.some(y => y.r > x.r && y.c === x.c && y.cs === x.cs)).sort((a, b) => a.r - b.r)[0] || null;
    /* 적합 | 부적합 | 해당 없음 이 열로 나뉜 표 — 머리 칸 아래에 ○ */
    const colHeads = cells.filter(x => RE_ONE.test(one(x.text)));
    const split = {}; colHeads.forEach(x => { (split[x.r] = split[x.r] || []).push(x); });
    const colRows = ans && picks.length ? [] : Object.keys(split).map(Number).sort((a, b) => a - b).filter(r => split[r].length >= 2 && new Set(split[r].map(h => valOf(h.text))).size === split[r].length
      && cells.some(y => y.r > r && y.c === split[r][0].c && hollow(y.text)));
    const headRow = ans && !colRows.length ? ans.r : colRows.length ? colRows[0] : picks.length ? picks[0].r : Infinity;
    /* 왼쪽 글 = 점검 항목 */
    const left = (x, stop) => {
      const lines = [];
      for (let r = x.r; r < x.r + x.rs; r++) {
        const row = cells.filter(y => y.r === r && y.c + y.cs <= (stop || x.c) && !blank(y) && !RE_COLON.test(y.text) && y.rs <= x.rs && !RE_PICK.test(y.text));
        const t = row.map(y => one(y.text)).join(" "); if (t) lines.push(t);
      }
      return lines.join("\n");
    };
    const push = (f) => { used.add(f.ref); fs.push(f); return f; };
    /* 1) 머리칸 */
    cells.forEach(x => {
      if (x.r >= headRow && headRow !== Infinity) return;
      const role = headRole(x.text), y = role && at2(x.r, x.c + x.cs);
      if (y && (blank(y) || (role === "date" && /^[\s.\/년월일]*$/.test(y.text))) && !used.has(y.ref) && y.r === x.r) push({ r: y.r, c: y.c, type: "head", role, q: one(x.text), ref: y.ref });
    });
    const colon = (x) => push({ r: x.r, c: x.c, type: "text", n: one(x.text).replace(RE_COLON, "").trim(), q: left(x), ref: x.ref });
    /* 2) 고르는 칸 */
    picks.forEach(x => { const opts = []; x.text.replace(RE_TOK, (m, b, t) => { opts.push([valOf(t), one(t)]); return m; }); push({ r: x.r, c: x.c, type: "pick", q: left(x), opts, ref: x.ref }); });
    /* 3) 답 열의 빈칸 */
    if (ans && !colRows.length) {
      const typ = picks.length || /답변|answer/i.test(tight(ans.text)) ? "text" : "mark";
      cells.filter(x => x.r > ans.r && x.c === ans.c && x.cs === ans.cs && blank(x) && !used.has(x.ref)).forEach(x => {
        const q = left(x); if (!q) return;
        push(typ === "mark" ? { r: x.r, c: x.c, type: "mark", q, ref: x.ref } : { r: x.r, c: x.c, type: "text", q, ref: x.ref, sub: !RE_NUM.test(q) });
      });
    }
    colRows.forEach((r0, i) => {
      const hs = split[r0], h0 = hs[0], end = colRows[i + 1] || Infinity;
      cells.filter(x => x.r > r0 && x.r < end && x.c === h0.c && hollow(x.text)).forEach(x => {
        const q = left(x, h0.c), cols = {};
        hs.forEach(h => { const y = at2(x.r, h.c); if (y && y.c === h.c && y.cs === h.cs && hollow(y.text)) cols[valOf(h.text)] = y.ref; });
        if (q && Object.keys(cols).length > 1) { Object.keys(cols).forEach(k => used.add(cols[k])); push({ r: x.r, c: x.c, type: "cols", q, opts: hs.filter(h => cols[valOf(h.text)]).map(h => [valOf(h.text), one(h.text)]), cols, ref: x.ref }); }
      });
    });
    /* 4) '이름 :' 칸 */
    cells.filter(x => x.r > (headRow === Infinity ? -1 : headRow - 1) && !used.has(x.ref) && one(x.text).length <= 60 && x.text.trim().indexOf("\n") < 0 && RE_COLON.test(x.text)).forEach(colon);
    /* 5) 글 아래 넓은 빈칸(총평) */
    if (fs.some(f => f.type !== "head")) cells.filter(x => blank(x) && !used.has(x.ref) && x.r > headRow && x.c <= minC && x.c + x.cs - 1 >= maxC && x.cs > 1).forEach(x => {
      const ls = [], src = [];
      for (let r = x.r - 1; r > headRow && ls.length < 3; r--) {
        const t = cells.filter(y => y.r === r && !blank(y));
        if (!t.length || t.some(y => used.has(y.ref)) || t.length > 1) break;
        ls.unshift(one(t[0].text)); src.push(t[0].ref); if (RE_NUM.test(t[0].text)) break;
      }
      if (ls.length) { src.forEach(k => used.add(k)); push({ r: x.r, c: x.c, type: "text", long: true, q: ls.join("\n"), ref: x.ref }); }
    });
    /* 6) 비고 칸 · 절 제목 */
    const notes = cells.filter(x => (ans && x.r === ans.r || colRows.indexOf(x.r) >= 0 || colRows.indexOf(x.r + x.rs - 1) >= 0) && RE_NOTE.test(tight(x.text.split("\n")[0])))[0];
    if (notes) fs.forEach(f => { if (f.type !== "head" && f.type !== "text") { const y = at2(f.r, notes.c); if (y && y.r === f.r && y.c === notes.c && !used.has(y.ref)) { f.note = y.ref; used.add(y.ref); } } });
    const secs = cells.filter(x => !blank(x) && x.c <= minC && !used.has(x.ref) && (colRows.indexOf(x.r) >= 0 ? RE_NUM.test(x.text) : x.r > headRow && x.c + x.cs - 1 >= maxC));
    fs.sort((a, b) => a.r - b.r || (a.type === "text") - (b.type === "text") || a.c - b.c);
    /* 번호 없는 줄(영문 · 딸린 칸)은 바로 위 항목의 것 */
    let last = null;
    fs.forEach(f => {
      if (f.type === "head") { out.push(f); return; }
      if (f.sub && last && last.type === "text" && last.r === f.r - 1 && last.c === f.c && !last.n) { last.q += "\n" + f.q; return; }
      if (f.type === "text" && f.n) { if (last && !RE_NUM.test(f.q)) f.q = last.q; }
      const s = secs.filter(x => x.r < f.r).pop(); if (s) f.sec = one(s.text);
      if (f.type !== "text" || !f.n || f.q !== (last && last.q)) last = f;
      out.push(f);
    });
  }
  /* → { fields[{ id, ref, type(head|pick|mark|cols|text), role, q 항목 글, n 칸 이름, opts[[값, 표기]], cols, note 비고 칸, sec 절, long }] } */
  function detect(pkg) {
    const raw = [];
    (pkg.kind === "xlsx" ? pkg.sheets.map(s => xlGrid(pkg, s)) : pkg.tables).forEach(g => detectGrid(g, raw));
    if (!raw.some(f => f.type !== "head")) throw fail("empty");
    const seen = {};
    const fields = raw.map(f => {
      if (f.type === "head" && f.role !== "etc") { if (seen[f.role]) f.role = "etc"; seen[f.role] = 1; }
      const o = { id: f.ref.replace(/[!:]/g, "_"), ref: f.ref, type: f.type, q: f.q || f.n || "" };
      ["role", "n", "opts", "cols", "note", "sec", "long"].forEach(k => { if (f[k]) o[k] = f[k]; });
      return o;
    });
    return { fields };
  }

  /* ── 채우기 ── data = { head{ date, by, 칸id: 글 }, v{ 칸id: ok|ng|na }, x{ 칸id: 글 } } */
  const MARK = { ok: "○", ng: "×", na: "N/A" };
  async function fill(pkg, fields, data) {
    const hd = data.head || {}, v = data.v || {}, x = data.x || {};
    fields.forEach(f => {
      const t = clean(f.type === "head" ? (f.role === "etc" ? hd[f.id] : hd[f.role]) : x[f.id]).replace(/\s+$/, ""), a = v[f.id];
      if (f.type === "head") { if (t) set(pkg, f.ref, t); return; }
      if (f.type === "text") { if (t) { const o = text(pkg, f.ref); set(pkg, f.ref, f.n ? o.replace(/\s+$/, "") + " " + t : t); } return; }
      let extra = t;
      if (f.note && t) { const o = text(pkg, f.note).trim(); set(pkg, f.note, o ? o + "\n" + t : t); extra = ""; }
      if (f.type === "pick") {
        if (!a && !extra) return;
        const o = text(pkg, f.ref);
        const s = a ? o.replace(RE_TOK, (m, b, k) => (valOf(k) === a ? "■ " : "□ ") + k) : o;
        set(pkg, f.ref, extra ? s + "\n" + extra : s);
      } else if (f.type === "cols") { if (a && f.cols[a]) set(pkg, f.cols[a], /[□☐]/.test(text(pkg, f.cols[a])) ? "■" : "○"); }
      else if (a || extra) set(pkg, f.ref, [a ? MARK[a] : "", extra].filter(Boolean).join("\n"));
    });
    return bytes(pkg);
  }
  const declOf = (u8) => { const m = /^\uFEFF?\s*(<\?xml[^>]*\?>\s*)/.exec(new TextDecoder().decode(u8.subarray(0, 200))); return m ? m[1] : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'; };
  function bytes(pkg) {
    if (pkg.kind === "hwpx") return H.build(pkg.pkg, {});
    const swap = {};
    if (pkg.kind === "xlsx") { pkg.sheets.forEach(s => { if (s.dirty) swap[s.path] = s.doc; }); if (pkg.stylesDirty) swap["xl/styles.xml"] = pkg.styles; }
    else swap["word/document.xml"] = pkg.doc;
    return H.zip(pkg.entries.map(e => swap[e.name] ? { name: e.name, data: enc(declOf(e.data) + new XMLSerializer().serializeToString(swap[e.name].documentElement)) } : { name: e.name, data: e.data, store: e.store }));
  }

  /* ── 인쇄 · PDF ── */
  const titled = (html, title) => html.replace(/<head>/, `<head><title>${esc(title)}</title>`);
  async function printDoc(name, u8, title) {
    const ext = extOf(name);
    if (ext === "hwpx") { const pkg = await H.open(u8); return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${H.css(pkg, {})}</style></head><body>${H.html(pkg)}</body></html>`; }
    if (ext === "docx") {
      const d = (await P.build(name, u8)).parts[0].doc;
      return titled(d, title).replace("</style>", "\n@page{size:A4;margin:0}html{background:#fff}body{padding:0}.pg{margin:0;box-shadow:none;max-width:none}.pg+.pg{break-before:page}.pg tr{break-inside:avoid}</style>");
    }
    return titled(P.printSheets(await H.unzip(u8)), title);
  }
  /* 원본이 없는 점검표 — A4 기록지. o = { title, sub, head[[이름, 값]], rows[[항목, 결과]], notes[[이름, 글]] } */
  function sheetDoc(o) {
    const hd = o.head || [], pairs = [];
    for (let i = 0; i < hd.length; i += 2) pairs.push(hd.slice(i, i + 2));
    const css = `@page{size:A4;margin:16mm 14mm;@bottom-center{content:counter(page) " / " counter(pages);font:9pt 'Malgun Gothic','Apple SD Gothic Neo',sans-serif}}
html,body{margin:0;background:#fff;color:#000}body{font:10.5pt/1.5 'Malgun Gothic','맑은 고딕','Apple SD Gothic Neo','Noto Sans KR','Noto Sans CJK KR',sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1{margin:0 0 2mm;font-size:18pt;text-align:center}.sub{margin:0 0 6mm;text-align:center;font-size:11pt}
table{width:100%;border-collapse:collapse;table-layout:fixed;margin:0 0 4mm}th,td{border:.35mm solid #000;padding:1.6mm 2.4mm;text-align:left;vertical-align:middle;word-break:keep-all;overflow-wrap:anywhere;white-space:pre-wrap}
th{background:#f0f2f1;font-weight:700;text-align:center}tr{break-inside:avoid}thead{display:table-header-group}.c{text-align:center}.big td{height:18mm;vertical-align:top}`;
    return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(o.title)}</title><style>${css}</style></head><body><h1>${esc(o.title)}</h1>${o.sub ? `<p class="sub">${esc(o.sub)}</p>` : ""}
<table><colgroup><col style="width:24mm"><col><col style="width:24mm"><col></colgroup><tbody>${pairs.map(p => `<tr>${p.map(([k, v]) => `<th>${esc(k)}</th><td${p.length === 1 ? ' colspan="3"' : ""}>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table>
${(o.rows || []).length ? `<table><colgroup><col style="width:16mm"><col><col style="width:34mm"></colgroup><thead><tr><th>번호</th><th>점검 항목</th><th>결과</th></tr></thead><tbody>${o.rows.map((r, i) => `<tr><td class="c">${i + 1}</td><td>${esc(r[0])}</td><td class="c">${esc(r[1])}</td></tr>`).join("")}</tbody></table>` : ""}
${(o.notes || []).length ? `<table class="big"><colgroup><col style="width:30mm"><col></colgroup><tbody>${o.notes.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</tbody></table>` : ""}</body></html>`;
  }
  /* 인쇄 대화상자(여기서 PDF 로 저장) — 파일 이름은 문서 제목을 따른다 */
  function print(html, title) {
    try {
      const fr = document.createElement("iframe");
      fr.style.cssText = "position:fixed;right:0;bottom:0;width:2px;height:2px;border:0;visibility:hidden";
      document.body.appendChild(fr);
      const w = fr.contentWindow, d = w.document, was = document.title;
      const back = () => { if (title && document.title === title) document.title = was; };
      d.open(); d.write(html); d.close();
      const fire = () => { try { if (title) document.title = title; w.onafterprint = back; w.focus(); w.print(); } catch (e) { back(); } };
      if (d.readyState === "complete") setTimeout(fire, 250); else fr.onload = () => setTimeout(fire, 250);
      setTimeout(() => { back(); try { fr.remove(); } catch (e) { /* 무시 */ } }, 60000);
    } catch (e) { SeMIS.toast("인쇄 대화상자를 열 수 없습니다.", true); }
  }
  const MIME = { xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", xlsm: "application/vnd.ms-excel.sheet.macroEnabled.12", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", hwpx: "application/hwp+zip" };
  function save(u8, name) {
    const url = URL.createObjectURL(new Blob([u8], { type: MIME[extOf(name)] || "application/octet-stream" }));
    const a = document.createElement("a");
    a.href = url; a.download = name; a.rel = "noopener";
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 4000);
  }
  const fileName = (parts, ext) => parts.map(p => one(p).replace(/[\\/:*?"<>|]/g, " ").trim()).filter(Boolean).join("_") + (ext ? "." + ext : "");

  window.SemisForm = { EXT, extOf, open, detect, fill, text, printDoc, sheetDoc, print, save, fileName };
})();
