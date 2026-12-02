// semis-logi-learn 로컬 검증 — Supabase RPC · 저장소 · Claude API 는 가짜로 바꿔 끼우고 함수를 실제로 띄워 요청한다.
// 실행: deno test --node-modules-dir=none --allow-net --allow-env --allow-read tools/edge/semis-logi-learn.test.ts   (포트 8000 사용)
import { assertEquals } from "jsr:@std/assert@1";

Deno.env.set("SUPABASE_URL", "https://supa.test");
Deno.env.set("SUPABASE_ANON_KEY", "anon");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "svc");
Deno.env.set("ANTHROPIC_API_KEY", "k");

type Call = { url: string; body: Record<string, unknown>; headers: Record<string, string> };
const calls: Call[] = [];
let who: Record<string, unknown> = { ok: true, kind: "user", rank: 3, role: "hq" };
let mediaOk: Record<string, unknown> = { ok: true, files: [{ i: 0, type: "video", path: "learn/aa11_v.mp4" }, { i: 2, type: "image", path: "docs/x.png" }] };
let aiText = '{"title":"11월 협의체","overview":"요약","body":"## 핵심\\n- 통로 확보","extra":1}';
let aiFails: { status: number; body: unknown }[] = [];   // 앞에서부터 하나씩 꺼내 Claude 응답으로
const aiModels: string[] = [];
let aiTexts: string[] = [];   // 앞에서부터 하나씩 꺼내 Claude 정상 답 글로(비면 aiText)
const meters: Record<string, unknown>[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: Request | URL | string, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("http://localhost")) return realFetch(input, init);
  let body: Record<string, unknown> = {};
  try { body = init && init.body && typeof init.body === "string" ? JSON.parse(init.body) : {}; } catch (_e) { body = {}; }
  calls.push({ url, body, headers: (init && init.headers || {}) as Record<string, string> });
  if (url.endsWith("/rpc/semis_logi_file_auth")) return new Response(JSON.stringify(who), { status: 200 });
  if (url.endsWith("/rpc/semis_logi_ai_meter")) { meters.push(body); return new Response('{"ok":true}', { status: 200 }); }
  if (url.endsWith("/rpc/semis_logi_learn_media_ok")) return new Response(JSON.stringify(mediaOk), { status: 200 });
  if (url.endsWith("/storage/v1/object/sign/semis-logi-files")) {
    const ps = (body.paths as string[]) || [];
    return new Response(JSON.stringify(ps.map((p) => ({ path: p, signedURL: "/object/sign/semis-logi-files/" + p + "?token=t", error: null }))), { status: 200 });
  }
  if (url.startsWith("https://supa.test/storage/v1/object/semis-logi-files/learn/")) return new Response(new Uint8Array([37, 80, 68, 70]), { status: 200 });
  if (url === "https://api.anthropic.com/v1/messages") {
    aiModels.push(String(body.model || ""));
    const f = aiFails.shift();
    if (f) return new Response(JSON.stringify(f.body), { status: f.status });
    const t = aiTexts.shift();
    if (t !== undefined) return new Response(JSON.stringify({ content: [{ type: "text", text: t }], usage: { input_tokens: 900, output_tokens: 250 } }), { status: 200 });
    return new Response(JSON.stringify({ content: [{ type: "text", text: aiText }] }), { status: 200 });
  }
  return new Response("{}", { status: 404 });
}) as typeof fetch;

await import("./semis-logi-learn.ts");
const post = async (body: unknown, o: { tok?: boolean; origin?: string } = {}) => {
  const h: Record<string, string> = { "content-type": "application/json", origin: o.origin ?? "https://hdrive.kr" };
  if (o.tok !== false) h["x-semis-token"] = "a".repeat(64);
  const r = await realFetch("http://localhost:8000/", { method: "POST", headers: h, body: JSON.stringify(body) });
  return { status: r.status, d: await r.json(), acao: r.headers.get("access-control-allow-origin") };
};
const K = "abcdefgh2345", TK = "f".repeat(48), RID = "lr" + "0".repeat(18);

Deno.test("media: 형식 검사 · 서비스 권한 확인 · learn/ 경로만 서명 · 3시간", async () => {
  assertEquals((await post({ op: "media", k: "bad", ticket: TK, rid: RID }, { tok: false })).d.error, "invalid");
  assertEquals((await post({ op: "media", k: K, ticket: "x", rid: RID }, { tok: false })).d.error, "invalid");
  calls.length = 0;
  const r = await post({ op: "media", k: K.toUpperCase(), ticket: TK, rid: RID }, { tok: false });
  assertEquals(r.status, 200);
  assertEquals(r.acao, "https://hdrive.kr");
  assertEquals(r.d.urls.length, 1, "docs/ 경로는 버림");
  assertEquals(r.d.urls[0].i, 0);
  assertEquals(r.d.expires, 10800);
  const chk = calls.find((c) => c.url.endsWith("/rpc/semis_logi_learn_media_ok"))!;
  assertEquals(chk.body, { p_k: K.toLowerCase(), p_ticket: TK, p_rid: RID });
  assertEquals(chk.headers.apikey, "svc", "서비스 키로 확인");
  const sg = calls.find((c) => c.url.endsWith("/object/sign/semis-logi-files"))!;
  assertEquals(sg.body.paths, ["learn/aa11_v.mp4"]);
  mediaOk = { ok: false, error: "start" };
  const r2 = await post({ op: "media", k: K, ticket: TK, rid: RID }, { tok: false });
  assertEquals([r2.status, r2.d.error], [403, "start"]);
});

Deno.test("sum: 세션 없음 401 · hq 미만 403 · 경로 · 글/PDF 요약 · 결과 다듬기", async () => {
  assertEquals((await post({ op: "sum", parts: [{ text: "가" }] }, { tok: false })).status, 401);
  who = { ok: true, kind: "user", rank: 2, role: "manager" };
  assertEquals((await post({ op: "sum", parts: [{ text: "가" }] })).status, 403);
  who = { ok: true, kind: "signer", rank: 0 };
  assertEquals((await post({ op: "sum", parts: [{ text: "가" }] })).status, 403);
  who = { ok: true, kind: "user", rank: 0, role: "hq", scoped: true, fol: { learn: [3, 0] } };
  assertEquals((await post({ op: "sum", parts: [{ text: "가" }] })).status, 403, "범위 계정 — 교육 전파 열람은 거절");
  who = { ok: true, kind: "user", rank: 0, role: "user", scoped: true, fol: { learn: [3, 3] } };
  assertEquals((await post({ op: "sum", parts: [{ text: "가" }] })).d.ok, true, "범위 계정 — 교육 전파 편집은 요약 가능");
  who = { ok: true, kind: "user", rank: 3, role: "hq" };
  assertEquals((await post({ op: "sum", parts: [{ path: "docs/a.pdf" }] })).d.error, "path");
  assertEquals((await post({ op: "sum", parts: [{ path: "learn/../a.pdf" }] })).d.error, "path");
  assertEquals((await post({ op: "sum", parts: [] })).d.error, "empty");
  calls.length = 0;
  let r = await post({ op: "sum", name: "결과.hwpx", title: "협의체", parts: [{ name: "결과.hwpx", text: "1. 통로 확보" }] });
  assertEquals(r.d.ok, true);
  assertEquals(r.d.data, { title: "11월 협의체", overview: "요약", body: "## 핵심\n- 통로 확보" });
  const ai = calls.find((c) => c.url === "https://api.anthropic.com/v1/messages")!;
  const msg = (ai.body.messages as { content: { type: string; text?: string }[] }[])[0].content;
  assertEquals(msg[0].type, "text");
  assertEquals(msg[msg.length - 1].text!.includes("관리자가 적은 교육명: 협의체"), true);
  calls.length = 0;
  r = await post({ op: "sum", parts: [{ path: "learn/ab12_a.pdf" }] });
  assertEquals(r.d.ok, true);
  const ai2 = calls.find((c) => c.url === "https://api.anthropic.com/v1/messages")!;
  assertEquals((ai2.body.messages as { content: { type: string }[] }[])[0].content[0].type, "document");
  // 동영상 장면 — JPEG base64 만, 10장까지, 장면마다 시간 표시
  assertEquals((await post({ op: "sum", parts: [{ name: "v.mp4", frame: "data:image/jpeg;base64,AAAA" }] })).d.error, "frame");
  assertEquals((await post({ op: "sum", parts: [{ name: "v.mp4", frame: "<script>alert(1)</script>" }] })).d.error, "frame");
  calls.length = 0;
  r = await post({ op: "sum", name: "v.mp4", parts: Array.from({ length: 12 }, (_, i) => ({ name: "v.mp4", frame: "AAAA".repeat(8), at: 65 * i })) });
  assertEquals(r.d.ok, true);
  const c3 = (calls.find((c) => c.url === "https://api.anthropic.com/v1/messages")!.body.messages as { content: { type: string; text?: string; source?: { media_type: string } }[] }[])[0].content;
  assertEquals(c3.filter((b) => b.type === "image").length, 10);
  assertEquals(c3.filter((b) => b.type === "image").every((b) => b.source!.media_type === "image/jpeg"), true);
  assertEquals(c3[2].text, "[동영상 장면 — v.mp4 · 1분 5초]");
  // 큰 요청 — 요약만 받는다
  assertEquals((await post({ op: "media", pad: "x".repeat(500000) }, { tok: false })).status, 413);
  assertEquals((await post({ op: "sum", parts: [{ text: "가" }], pad: "x".repeat(500000) })).d.ok, true);
  assertEquals((await post({ op: "sum", parts: [{ text: "가" }], pad: "x".repeat(3100000) })).status, 413);
  aiText = "죄송합니다";
  assertEquals((await post({ op: "sum", parts: [{ text: "가" }] })).d.error, "parse");
});

Deno.test("sum 오류 분류: 크레딧 · 키 · PDF 거절 · 붐빔(다음 모델로) · 모르는 오류 = 상태 코드 · 체계도 지침", async () => {
  aiText = '{"title":"t","overview":"o","body":"b"}';
  who = { ok: true, kind: "user", rank: 3, role: "hq" };
  const E = (status: number, type: string, message: string) => ({ status, body: { type: "error", error: { type, message } } });
  const run = async (fails: { status: number; body: unknown }[]) => { aiFails = fails.slice(); aiModels.length = 0; return (await post({ op: "sum", parts: [{ path: "learn/ab12_a.pdf" }] })).d; };
  let d = await run([E(400, "invalid_request_error", "Your credit balance is too low to access the Anthropic API.")]);
  assertEquals([d.ok, d.error, d.status], [false, "credit", 400]);
  assertEquals(d.detail.includes("credit balance"), true, "사유를 돌려줌");
  assertEquals(aiModels.length, 1, "크레딧은 다른 모델로 넘기지 않음");
  assertEquals((await run([E(401, "authentication_error", "invalid x-api-key")])).error, "bad_key");
  assertEquals((await run([E(400, "invalid_request_error", "The PDF specified was not valid.")])).error, "pdf");
  assertEquals((await run([E(413, "request_too_large", "Request exceeds the maximum size")])).error, "too_large");
  assertEquals((await run([E(400, "invalid_request_error", "messages: something else")])).error, "ai 400");
  d = await run([E(529, "overloaded_error", "Overloaded")]);
  assertEquals(d.ok, true, "붐비면 다음 모델로");
  assertEquals(aiModels, ["claude-haiku-5-5", "claude-sonnet-5-5"]);
  d = await run([E(404, "not_found_error", "model"), E(529, "overloaded_error", "o"), E(529, "overloaded_error", "o"), E(529, "overloaded_error", "o")]);
  assertEquals([d.ok, d.error], [false, "busy"], "모두 붐비면 busy");
  assertEquals(aiModels.length, 4);
  aiFails = [];
  const src = await Deno.readTextFile(new URL("./semis-logi-learn.ts", import.meta.url));
  assertEquals(/비상연락 · 보고 체계도 · 조직도 · 흐름도/.test(src) && /직책 · 부서로 적는다/.test(src), true, "체계도 지침");
  assertEquals(/금지 · 위험 · 절대 하지 말 것.*\{빨강:짧은 말\}.*많아도 3곳/.test(src), true, "금지 = 빨간 글자 지침(learn-md.js 서식과 같은 모양)");
});

Deno.test("출처 · 형식: 다른 출처 403 · GET 405 · 모르는 op", async () => {
  assertEquals((await post({ op: "media" }, { origin: "https://evil.example" })).status, 403);
  const g = await realFetch("http://localhost:8000/", { method: "GET" });
  assertEquals(g.status, 405); await g.body?.cancel();
  assertEquals((await post({ op: "nope" })).d.error, "op");
});

Deno.test("sum 저가 모델 먼저 · 본문 비거나 JSON 아님 → 상위 모델로 한 번 더 · 사용량 기록", async () => {
  aiText = '{"title":"t","overview":"o","body":"b"}';
  who = { ok: true, kind: "user", rank: 3, role: "hq" };
  const run = async (texts: string[]) => { aiFails = []; aiTexts = texts.slice(); aiModels.length = 0; meters.length = 0; return (await post({ op: "sum", parts: [{ path: "learn/ab12_a.pdf" }] })).d; };
  let d = await run(['{"title":"보안교육","overview":"o","body":"## 요점\\n- 하나"}']);
  assertEquals([d.ok, d.model, d.data.title, aiModels.length], [true, "claude-haiku-5-5", "보안교육", 1], "저가 모델 답");
  assertEquals(meters, [{ p_fn: "sum", p_model: "claude-haiku-5-5", p_in: 900, p_cw: 0, p_cr: 0, p_out: 250 }], "사용량 기록");
  d = await run(['{"title":"빈 본문","overview":"o","body":"  "}', '{"title":"상위","overview":"o","body":"본문"}']);
  assertEquals([d.model, d.data.title, aiModels], ["claude-sonnet-5-5", "상위", ["claude-haiku-5-5", "claude-sonnet-5-5"]], "본문 비면 상위 모델");
  assertEquals(meters.map((x) => x.p_model), ["claude-haiku-5-5", "claude-sonnet-5-5"]);
  d = await run(["요약할 수 없습니다", '{"title":"상위","overview":"o","body":"본문"}']);
  assertEquals([d.model, d.data.title], ["claude-sonnet-5-5", "상위"], "JSON 아님 → 상위 모델");
  d = await run(["...", "..."]);
  assertEquals([d.ok, d.error, aiModels.length], [false, "parse", 2], "둘 다 못 읽음 → parse(한 번만 더)");
  aiTexts = [];
});
