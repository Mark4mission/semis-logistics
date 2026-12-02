/* H:drive — Supabase Edge Function "semis-logi-learn" (교육 전파 · 서명)
   - op "media": 학습 화면(learn.html, 로그인 없음)이 시작한 뒤 교육 자료(그림 · 동영상) 서명 URL(3시간).
     표 · 시작 기록 · 경로는 public.semis_logi_learn_media_ok(서비스 권한만)가 확인하고 learn/ 경로만 준다
   - op "sum": 관리 화면(hq 이상 세션)이 올린 자료를 실무자용 한 쪽 요약으로. PDF · 그림은 저장소 learn/ 원본,
     워드 · 한글 · 엑셀 · 파워포인트는 화면이 뽑은 글(text), 동영상은 화면이 뽑은 장면(frame = JPEG base64, 10장까지).
     민감보안정보 교육은 화면이 부르지 않는다
   - 올리기 · 관리 화면의 열람 서명은 기존 semis-logi-files(폴더 learn = 기본 등급 3)
   - 모델: Haiku 5.5 먼저 · 못 미더우면 Sonnet 5.5 로 한 번 더. 호출마다 토큰 수를 public.semis_logi_ai_meter(서비스 권한)로 센다
   - 배포: Supabase MCP deploy_edge_function (verify_jwt false — 위의 표 · 세션 확인으로 대신). 이 파일이 원본 */

const SUPA = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const BUCKET = "semis-logi-files";
const STORAGE = SUPA + "/storage/v1";
const ORIGINS = ["https://hdrive.kr", "https://mark4mission.github.io"];
const LOCAL_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const MEDIA_EXPIRES = 3 * 3600;
const AI_URL = "https://api.anthropic.com/v1/messages";
/* 저가 모델(Haiku 5.5) 먼저 — 답이 JSON 이 아니거나 본문이 비면 상위 모델(Sonnet 5.5)로 한 번 더(askJSON) */
const AI_MODELS = ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-sonnet-4-5", "claude-haiku-4-5"];
const AI_NEXT = [404, 500, 529];          // 이 응답이면 다음 모델로
const AI_MAX_PDF = 15 * 1024 * 1024, AI_MAX_IMG = 5 * 1024 * 1024, MAX_TEXT = 60000;
const MAX_BODY = 400000, MAX_BODY_SUM = 3000000, MAX_FRAMES = 10, MAX_FRAME = 400000, MAX_FILES = 4;
const B64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const AI_IMG: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };
const SUM_SYSTEM = `당신은 항공화물터미널 안전보안 부서의 교육 담당입니다. 첨부 자료(공문 · 보고서 · 규정 · 발표 자료 · 사진)를 현장 실무자(화물 조업 · 보안검색 · 사무 직원)가 휴대폰으로 2~3분 안에 읽고, 「교육 실시 결과 기록부」의 '교육 내용' 한 칸(A4 3분의 1쪽)에 그대로 들어갈 분량의 핵심 요약 교육 자료로 만듭니다.
JSON 객체 하나로만 답합니다. 설명 · 코드펜스 금지.
{"title": "교육명(40자 이내)", "overview": "무엇을 왜 알려 주는지 2문장", "body": "요약 본문"}
body 규칙:
- 실무자가 지켜야 할 것 · 달라진 것 · 하지 말아야 할 것 · 보고할 곳 위주. 회의 경과 · 인사말 · 참석자 명단 · 결재 문구는 뺀다.
- 분량: 700자 안팎(많아도 1,000자). 소제목 2~4개.
- 형식: "## 소제목" 줄, "- " 목록 줄, 일반 문단. 강조는 **굵게**.
- 빨간 글자: 금지 · 위험 · 절대 하지 말 것(예: 촬영 금지, 무단 출입 금지, 반입 금지, 지연 보고 금지)만 {빨강:짧은 말} 로 쓴다. 한 줄 안 20자 이내, 많아도 3곳, 금지가 없으면 쓰지 않는다. 다른 색 · 다른 표시는 쓰지 않는다.
- 표: 기준 · 비교 · 일정처럼 표가 더 읽기 쉬울 때만 하나. "| 구분 | 내용 |" 줄로 쓰고 둘째 줄은 "|---|---|". 4칸 · 6줄 이내.
- 흐름: 절차 · 보고 순서는 "[발견] -> [신고] -> [조치]" 처럼 대괄호와 -> 로 한 줄. 5단계 이내, 하나만.
- 자료의 그림 · 도표 · 사진에 담긴 내용도 읽어 글 · 표 · 흐름으로 옮긴다. 링크 · 그림 삽입 · HTML 금지.
- 비상연락 · 보고 체계도 · 조직도 · 흐름도처럼 그림(상자 · 화살표)이 중심인 자료: 글이 흩어져 있어도 상자 사이 화살표를 따라 읽는다. 상황(보안사고 · 위협 등) → 누가 먼저 누구에게 알리는지를 흐름 한 줄로, 기관 · 부서 · 직책별 역할과 연락 대상(누구에게 · 언제 · 무엇을)을 표로 정리하고, 실무자가 할 일(발견 즉시 보고 · 근무시간 외 연락처 확인 등)을 목록으로 덧붙인다. 사람 이름 · 전화번호 대신 직책 · 부서로 적는다.
- 동영상 장면(시간 순 정지 화면)이 오면 화면에 보이는 제목 · 자막 · 글 · 도표 · 장면만 근거로 정리한다. 말소리는 알 수 없으니 짐작해서 채우지 않고, 읽을 내용이 적으면 짧게 쓴다.
- 쉬운 말, 업무 용어는 그대로. 자료에 있는 사실만. 날짜 · 수치 · 조항은 자료 그대로. 전화번호 · 주민번호 · 개인 연락처는 옮기지 않는다.`;

type Who = { ok: boolean; kind?: string; rank?: number; fol?: Record<string, number[]> };

function cors(origin: string): Record<string, string> {
  const allow = ORIGINS.includes(origin) || LOCAL_RE.test(origin) ? origin : ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "content-type, x-semis-token, apikey, authorization, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "3600",
    "Vary": "Origin"
  };
}
function json(body: unknown, status: number, origin: string): Response {
  return new Response(JSON.stringify(body), {
    status, headers: { ...cors(origin), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}
const svc = (extra: Record<string, string> = {}) => ({ apikey: SERVICE, Authorization: "Bearer " + SERVICE, ...extra });
const encPath = (p: string) => p.split("/").map(encodeURIComponent).join("/");
const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const LEARN_PATH = /^learn\/[A-Za-z0-9._-]{4,160}$/;

async function whoAmI(req: Request): Promise<Who> {
  const tok = req.headers.get("x-semis-token") || "";
  if (!/^[0-9a-f]{64}$/.test(tok)) return { ok: false };
  try {
    const r = await fetch(SUPA + "/rest/v1/rpc/semis_logi_file_auth", {
      method: "POST",
      headers: { apikey: ANON, Authorization: "Bearer " + ANON, "Content-Type": "application/json", "x-semis-token": tok },
      body: "{}"
    });
    if (!r.ok) return { ok: false };
    const d = await r.json();
    if (!d || !d.ok) return { ok: false };
    const fol = d.fol && typeof d.fol === "object" && !Array.isArray(d.fol) ? d.fol as Record<string, number[]> : undefined;
    return { ok: true, kind: String(d.kind), rank: Number(d.rank) || 0, fol };
  } catch (_e) {
    return { ok: false };
  }
}

async function signPaths(paths: string[]): Promise<Record<string, string>> {
  const r = await fetch(STORAGE + "/object/sign/" + BUCKET, {
    method: "POST", headers: svc({ "Content-Type": "application/json" }),
    body: JSON.stringify({ expiresIn: MEDIA_EXPIRES, paths })
  });
  if (!r.ok) throw new Error("sign " + r.status);
  const rows = await r.json() as { path?: string; signedURL?: string | null; error?: string | null }[];
  const out: Record<string, string> = {};
  (Array.isArray(rows) ? rows : []).forEach((x) => {
    if (x && x.path && x.signedURL && !x.error) out[x.path] = encodeURI(STORAGE + x.signedURL);
  });
  return out;
}

async function media(body: Record<string, unknown>, origin: string): Promise<Response> {
  const k = String(body.k || "").trim().toLowerCase(), ticket = String(body.ticket || ""), rid = String(body.rid || "");
  if (!/^[a-z2-9]{12}$/.test(k) || !/^[0-9a-f]{48}$/.test(ticket) || !/^lr[0-9a-f]{18}$/.test(rid)) return json({ ok: false, error: "invalid" }, 400, origin);
  const r = await fetch(SUPA + "/rest/v1/rpc/semis_logi_learn_media_ok", {
    method: "POST", headers: svc({ "Content-Type": "application/json" }), body: JSON.stringify({ p_k: k, p_ticket: ticket, p_rid: rid })
  });
  if (!r.ok) return json({ ok: false, error: "check" }, 502, origin);
  const d = await r.json() as { ok?: boolean; error?: string; files?: { i: number; type: string; path: string }[] };
  if (!d || !d.ok) return json({ ok: false, error: String((d && d.error) || "check") }, 403, origin);
  const files = (Array.isArray(d.files) ? d.files : []).filter((f) => f && LEARN_PATH.test(String(f.path || ""))).slice(0, 30);
  const urls = files.length ? await signPaths(files.map((f) => f.path)) : {};
  return json({ ok: true, expires: MEDIA_EXPIRES, urls: files.filter((f) => urls[f.path]).map((f) => ({ i: f.i, type: f.type, url: urls[f.path] })) }, 200, origin);
}

function b64(u8: Uint8Array): string {
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function pickJson(t: string): Record<string, unknown> | null {
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(t.slice(a, b + 1)); } catch (_e) { return null; }
}

/* Claude 호출 — after 가 있으면 그 다음 모델부터. 모델이 없거나(404) 잠깐 붐비면(500 · 529) 다음 모델로 */
async function callAI(apiKey: string, req: Record<string, unknown>, after = ""): Promise<{ res: Response | null; model: string }> {
  const envModel = Deno.env.get("LOGI_AI_MODEL");
  const all = envModel ? [envModel, ...AI_MODELS.filter((m) => m !== envModel)] : AI_MODELS.slice();
  const models = after ? all.slice(all.indexOf(after) + 1) : all;
  let res: Response | null = null, model = "";
  for (let i = 0; i < models.length; i++) {
    model = models[i];
    res = await fetch(AI_URL, {
      method: "POST",
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model, ...req })
    });
    if (!AI_NEXT.includes(res.status) || i === models.length - 1) break;
    try { await res.body?.cancel(); } catch (_e) { /* 없음 */ }
  }
  return { res, model };
}
type Usage = { input_tokens?: number; output_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number };
/* 사용량(토큰 수만, semis-logi-files 와 같은 규칙) — 기록 실패는 답에 영향 없음 */
async function meter(fn: string, model: string, u: Usage | undefined): Promise<void> {
  const x = u || {};
  try {
    const r = await fetch(SUPA + "/rest/v1/rpc/semis_logi_ai_meter", {
      method: "POST", headers: svc({ "Content-Type": "application/json" }),
      body: JSON.stringify({ p_fn: fn, p_model: model, p_in: x.input_tokens || 0, p_cw: x.cache_creation_input_tokens || 0,
        p_cr: x.cache_read_input_tokens || 0, p_out: x.output_tokens || 0 })
    });
    try { await r.body?.cancel(); } catch (_e) { /* 없음 */ }
  } catch (_e) { /* 기록 실패 무시 */ }
}
async function takeJSON(fn: string, res: Response, model: string): Promise<Record<string, unknown> | null> {
  const d = await res.json() as { content?: { type: string; text?: string }[]; usage?: Usage };
  await meter(fn, model, d.usage);
  return pickJson((d.content || []).filter((b) => b.type === "text").map((b) => b.text || "").join("\n"));
}
type AiJson = { ok: true; o: Record<string, unknown>; model: string } | { ok: false; res: Response | null; model: string; parse?: boolean };
/* JSON 답 — 저가 모델(haiku) 답이 JSON 이 아니거나 weak(o) 면 다음 모델로 한 번 더. 그 모델이 실패하면 처음 답(있으면)을 쓴다 */
async function askJSON(fn: string, apiKey: string, req: Record<string, unknown>, weak: (o: Record<string, unknown>) => boolean): Promise<AiJson> {
  const a = await callAI(apiKey, req);
  if (!a.res || !a.res.ok) return { ok: false, res: a.res, model: a.model };
  const o = await takeJSON(fn, a.res, a.model);
  if (o && !weak(o)) return { ok: true, o, model: a.model };
  if (/haiku/.test(a.model)) {
    const b = await callAI(apiKey, req, a.model);
    if (b.res && b.res.ok) {
      const o2 = await takeJSON(fn, b.res, b.model);
      if (o2) return { ok: true, o: o2, model: b.model };
    } else if (b.res) {
      console.error(fn, "다시 읽기", b.model, b.res.status);
      try { await b.res.body?.cancel(); } catch (_e) { /* 없음 */ }
    }
  }
  return o ? { ok: true, o, model: a.model } : { ok: false, res: null, model: a.model, parse: true };
}
/* Claude 오류 → 화면 코드(semis-logi-files 와 같은 규칙). 오류 본문(종류 · 설명 200자)을 함수 기록에 남기고 detail 로 돌려준다(키 · 자료 내용은 없음) */
export function aiCode(status: number, type: string, msg: string): string {
  if (status === 401 || status === 403) return "bad_key";
  if (/credit balance|billing|purchase credits|usage limit|spend(ing)? limit/i.test(msg)) return "credit";
  if (status === 429 || status === 529 || type === "overloaded_error" || type === "rate_limit_error") return "busy";
  if (status === 413 || type === "request_too_large") return "too_large";
  if (status === 400 && /\bpdf\b|document/i.test(msg)) return "pdf";
  return "ai " + status;
}
async function aiFail(tag: string, res: Response, model: string, origin: string): Promise<Response> {
  let type = "", msg = "";
  try {
    const e = await res.json() as { error?: { type?: string; message?: string } };
    type = str(e && e.error && e.error.type, 60); msg = str(e && e.error && e.error.message, 200);
  } catch (_e) { /* 본문 없음 */ }
  console.error(tag, model, res.status, type, msg);
  return json({ ok: false, error: aiCode(res.status, type, msg), status: res.status, detail: msg }, 200, origin);
}

async function summarize(w: Who, body: Record<string, unknown>, origin: string): Promise<Response> {
  /* 범위 계정은 교육 전파 · 서명 '편집'(learn 폴더 올리기 3)일 때만 */
  const rk = w.fol ? Number((w.fol.learn || [])[1] ?? 0) : (w.rank ?? 0);
  if (w.kind !== "user" || rk < 3) return json({ ok: false, error: "forbidden" }, 403, origin);
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY") || "";
  if (!apiKey) return json({ ok: false, error: "no_key" }, 200, origin);
  const name = str(body.name, 160);
  const parts = (Array.isArray(body.parts) ? body.parts : []).slice(0, MAX_FILES + MAX_FRAMES) as Record<string, unknown>[];
  const blocks: Record<string, unknown>[] = [];
  let textLeft = MAX_TEXT, nFile = 0, nFrame = 0;
  for (const p of parts) {
    if (!p || typeof p !== "object") continue;
    if (typeof p.frame === "string") {
      if (nFrame >= MAX_FRAMES) continue;
      if (p.frame.length < 16 || p.frame.length > MAX_FRAME || !B64_RE.test(p.frame)) return json({ ok: false, error: "frame" }, 400, origin);
      nFrame++;
      const at = Math.max(0, Math.min(86400, Math.round(Number(p.at) || 0)));
      blocks.push({ type: "text", text: `[동영상 장면 — ${str(p.name, 160) || "동영상"} · ${Math.floor(at / 60)}분 ${at % 60}초]` });
      blocks.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: p.frame } });
      continue;
    }
    if (nFile >= MAX_FILES) continue;
    nFile++;
    const text = typeof p.text === "string" ? p.text.slice(0, textLeft) : "";
    if (text.trim()) { textLeft -= text.length; blocks.push({ type: "text", text: `[자료 — ${str(p.name, 160) || "파일"}]\n${text}` }); continue; }
    const path = String(p.path || "");
    if (!LEARN_PATH.test(path)) return json({ ok: false, error: "path" }, 400, origin);
    const ext = (path.split(".").pop() || "").toLowerCase();
    if (ext !== "pdf" && !AI_IMG[ext]) return json({ ok: false, error: "unsupported" }, 200, origin);
    const f = await fetch(STORAGE + "/object/" + BUCKET + "/" + encPath(path), { headers: svc() });
    if (!f.ok) return json({ ok: false, error: "file" }, 404, origin);
    const u8 = new Uint8Array(await f.arrayBuffer());
    if (ext === "pdf") {
      if (u8.length > AI_MAX_PDF) return json({ ok: false, error: "too_large" }, 200, origin);
      blocks.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: b64(u8) } });
    } else {
      if (u8.length > AI_MAX_IMG) return json({ ok: false, error: "too_large" }, 200, origin);
      blocks.push({ type: "image", source: { type: "base64", media_type: AI_IMG[ext], data: b64(u8) } });
    }
  }
  if (!blocks.length) return json({ ok: false, error: "empty" }, 400, origin);
  const hint = str(body.title, 80);
  blocks.push({ type: "text", text: `${hint ? "관리자가 적은 교육명: " + hint + "\n" : ""}파일 이름: ${name || "-"}\n첨부 자료를 실무자용 한 쪽 요약으로 만들어 JSON 으로만 답하세요.` });
  const r = await askJSON("sum", apiKey, { max_tokens: 3000, system: SUM_SYSTEM, messages: [{ role: "user", content: blocks }] }, (o) => !str(o.body, 6000));
  if (!r.ok) return r.res ? await aiFail("sum", r.res, r.model, origin) : json({ ok: false, error: r.parse ? "parse" : "ai" }, 200, origin);
  const o = r.o;
  return json({ ok: true, model: r.model, data: { title: str(o.title, 80), overview: str(o.overview, 600), body: str(o.body, 6000) } }, 200, origin);
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") || "";
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== "POST") return json({ ok: false, error: "method" }, 405, origin);
  if (origin && !ORIGINS.includes(origin) && !LOCAL_RE.test(origin)) return json({ ok: false, error: "origin" }, 403, origin);
  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY_SUM) return json({ ok: false, error: "too_large" }, 413, origin);
    body = JSON.parse(raw);
    // 동영상 장면이 실리는 요약만 크게 받는다
    if (raw.length > MAX_BODY && String((body && body.op) || "") !== "sum") return json({ ok: false, error: "too_large" }, 413, origin);
  } catch (_e) { return json({ ok: false, error: "bad_json" }, 400, origin); }
  const op = String((body && body.op) || "");
  try {
    if (op === "media") return await media(body, origin);
    if (op === "sum") {
      const w = await whoAmI(req);
      if (!w.ok) return json({ ok: false, error: "auth" }, 401, origin);
      return await summarize(w, body, origin);
    }
    return json({ ok: false, error: "op" }, 400, origin);
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message || e).slice(0, 80) }, 500, origin);
  }
});
