// semis-logi-files 로컬 검증(v1.59 직원 접수 desk-in 중심) — Supabase RPC · 저장소 · Claude API 는 가짜로 바꿔 끼우고 함수를 실제로 띄워 요청한다.
// 실행: deno test --allow-net --allow-env tools/edge/semis-logi-files.test.ts   (포트 8000 사용)
import { assertEquals } from "jsr:@std/assert@1";

Deno.env.set("SUPABASE_URL", "https://supa.test");
Deno.env.set("SUPABASE_ANON_KEY", "anon");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "svc");
Deno.env.set("ANTHROPIC_API_KEY", "k");

type Call = { url: string; body: Record<string, unknown> };
const calls: Call[] = [];
const aiQueue: { status: number; body: unknown }[] = [];   // 다음 Claude 응답(비면 정상 응답)
const aiErr = (status: number, type: string, message: string) => ({ status, body: { type: "error", error: { type, message } } });
let who: Record<string, unknown> = { ok: true, kind: "user", rank: 1, role: "user", who: "u1" };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: Request | URL | string, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("http://localhost")) return realFetch(input, init);
  let body: Record<string, unknown> = {};
  try { body = init && init.body && typeof init.body === "string" ? JSON.parse(init.body) : {}; } catch (_e) { body = {}; }
  calls.push({ url, body });
  if (url.endsWith("/rpc/semis_logi_file_auth")) return new Response(JSON.stringify(who), { status: 200 });
  if (url.endsWith("/rpc/semis_logi_ai_meter")) return new Response('{"ok":true}', { status: 200 });
  if (url.includes("/storage/v1/object/upload/sign/")) return new Response(JSON.stringify({ url: "/object/upload/sign/x?token=t" }), { status: 200 });
  if (url.endsWith("/storage/v1/object/sign/semis-logi-files")) {
    const ps = (body.paths as string[]) || [];
    return new Response(JSON.stringify(ps.map((p) => ({ path: p, signedURL: "/object/sign/semis-logi-files/" + p + "?token=t", error: null }))), { status: 200 });
  }
  if (url.endsWith("/storage/v1/object/copy")) return new Response(JSON.stringify({ Key: "ok" }), { status: 200 });
  if (url === "https://api.anthropic.com/v1/messages") {
    const r = aiQueue.shift();
    if (r) return new Response(JSON.stringify(r.body), { status: r.status });
    return new Response(JSON.stringify({ content: [{ type: "text", text: '{"type":"notice","title":"회의"}' }] }), { status: 200 });
  }
  if (url.includes("/storage/v1/object/semis-logi-files/")) return new Response(new Uint8Array([37, 80, 68, 70]), { status: 200 });
  return new Response("{}", { status: 404 });
}) as typeof fetch;

await import("./semis-logi-files.ts");
const TOK = "a".repeat(64);
const post = async (body: unknown) => {
  const r = await realFetch("http://localhost:8000/", { method: "POST", headers: { "content-type": "application/json", "x-semis-token": TOK, origin: "https://mark4mission.github.io" }, body: JSON.stringify(body) });
  return { status: r.status, d: await r.json() };
};
const as = (role: string, rank: number, kind = "user") => { who = { ok: true, kind, rank, role, who: role }; };
const up = (prefix: string) => post({ op: "upload", prefix, name: "이수증 a.pdf", size: 10, type: "application/pdf" });

Deno.test("desk-in 올리기: 내부 직원(user · manager · hq · admin)만 · 협력업체 · 서명 세션 거절 · 경로 형식", async () => {
  for (const [role, rank] of [["user", 1], ["manager", 2], ["hq", 3], ["admin", 4]] as [string, number][]) {
    as(role, rank);
    const r = await up("desk-in");
    assertEquals(r.status, 200, role);
    assertEquals(/^desk-in\/[a-z0-9]{12,24}_[A-Za-z0-9._-]{1,80}$/.test(r.d.path), true, "접수함 SQL 경로 형식과 같음: " + r.d.path);
  }
  as("vendor", 1);
  assertEquals((await up("desk-in")).d.error, "forbidden", "협력업체");
  as("vendor", 3);
  assertEquals((await up("desk-in")).d.error, "forbidden", "편집 협력업체도");
  as("", 0, "signer");
  assertEquals((await up("desk-in")).d.error, "forbidden", "서명 세션");
  as("user", 1);
  assertEquals((await up("desk")).d.error, "forbidden", "desk/ 는 그대로 3");
});

Deno.test("desk-in 열람 · 판독 · 복사: 안전보안파트 이상 · 복사는 desk · desk-in → 다른 폴더만", async () => {
  as("user", 1);
  let r = await post({ op: "sign", paths: ["desk-in/abcdefghijkl_a.pdf"] });
  assertEquals([Object.keys(r.d.urls).length, r.d.denied.length], [0, 1], "직원은 열람 불가(본인 것도)");
  r = await post({ op: "desk-read", path: "desk-in/abcdefghijkl_a.txt", text: "본문" });
  assertEquals(r.d.error, "forbidden", "직원 판독 불가");
  as("hq", 3);
  r = await post({ op: "sign", paths: ["desk-in/abcdefghijkl_a.pdf"] });
  assertEquals(Object.keys(r.d.urls).length, 1, "hq 열람");
  r = await post({ op: "desk-read", path: "desk-in/abcdefghijkl_a.txt", name: "a.txt", text: "보안회의 안내" });
  assertEquals([r.status, r.d.ok, r.d.data.type], [200, true, "notice"], "hq 판독(desk-in)");
  r = await post({ op: "desk-read", path: "docs/abcdefghijkl_a.txt", text: "x" });
  assertEquals(r.d.error, "path", "다른 폴더 판독 불가");
  r = await post({ op: "copy", from: "desk-in/abcdefghijkl_a.pdf", prefix: "schedules" });
  assertEquals([r.d.ok, /^schedules\//.test(r.d.path)], [true, true], "desk-in → schedules");
  r = await post({ op: "copy", from: "desk/abcdefghijkl_a.pdf", prefix: "desk-in" });
  assertEquals(r.d.error, "prefix", "desk-in 으로 복사 불가");
  r = await post({ op: "copy", from: "docs/abcdefghijkl_a.pdf", prefix: "schedules" });
  assertEquals(r.d.error, "path", "원본은 desk · desk-in 만");
  as("manager", 2);
  r = await post({ op: "copy", from: "desk-in/abcdefghijkl_a.pdf", prefix: "minutes" });
  assertEquals(r.d.error, "forbidden", "manager 는 desk-in 원본 열람 불가 → 복사 불가");
});

Deno.test("범위 계정(메뉴 범위): 폴더표(fol)로만 판정 · 등급만 보는 기능 거절", async () => {
  who = { ok: true, kind: "user", rank: 0, role: "hq", who: "s1", scoped: true, fol: { schedules: [3, 3], audits: [2, 0], bbs1: [1, 0], "docs-ssi": [2, 0] } };
  assertEquals((await up("schedules")).status, 200, "편집 폴더 올리기");
  assertEquals((await up("audits")).d.error, "forbidden", "열람 폴더 올리기 거절");
  assertEquals((await up("training")).d.error, "forbidden", "범위 밖 폴더");
  assertEquals((await up("desk-in")).d.error, "forbidden", "직원 접수 제외(내부 계정이라도)");
  let r = await post({ op: "sign", paths: ["audits/abcdefghijkl_a.pdf", "bbs1/abcdefghijkl_b.png", "training/abcdefghijkl_c.pdf", "docs-ssi/abcdefghijkl_d.pdf"] });
  assertEquals([Object.keys(r.d.urls).sort().join(","), r.d.denied.length], ["audits/abcdefghijkl_a.pdf,bbs1/abcdefghijkl_b.png", 2], "열람 = 폴더 등급 이상만(SSI 3 · 범위 밖 거절)");
  r = await post({ op: "desk-read", path: "desk/abcdefghijkl_a.txt", text: "x" });
  assertEquals(r.d.error, "forbidden", "접수 판독 거절(등급 0)");
  r = await post({ op: "copy", from: "desk/abcdefghijkl_a.pdf", prefix: "schedules" });
  assertEquals(r.d.error, "forbidden", "복사 거절");
});

Deno.test("Claude 오류 분류(v1.92): 크레딧 · PDF · 붐빔 · 다음 모델 · 상세 문구", async () => {
  as("hq", 3);
  const read = () => post({ op: "desk-read", path: "desk/abcdefghijkl_a.pdf", name: "a.pdf" });
  const n0 = () => calls.filter((c) => c.url === "https://api.anthropic.com/v1/messages").length;
  aiQueue.push(aiErr(400, "invalid_request_error", "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits."));
  let r = await read();
  assertEquals([r.status, r.d.ok, r.d.error, r.d.status], [200, false, "credit", 400], "크레딧 부족");
  assertEquals(/credit balance/.test(r.d.detail), true, "상세 문구");
  aiQueue.push(aiErr(400, "invalid_request_error", "You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC."));
  assertEquals((await read()).d.error, "credit", "사용 한도");
  aiQueue.push(aiErr(400, "invalid_request_error", "messages.0.content.0.pdf.source: The PDF specified was not valid."));
  assertEquals((await read()).d.error, "pdf", "PDF 처리 실패");
  aiQueue.push(aiErr(400, "invalid_request_error", "max_tokens: Field required"));
  r = await read();
  assertEquals([r.d.error, r.d.detail], ["ai 400", "max_tokens: Field required"], "그 밖 400 은 상태 번호 + 상세");
  aiQueue.push(aiErr(401, "authentication_error", "invalid x-api-key"));
  assertEquals((await read()).d.error, "bad_key", "키 오류");
  let n = n0();
  aiQueue.push(aiErr(529, "overloaded_error", "Overloaded"));
  r = await read();
  assertEquals([r.d.ok, r.d.data.type, n0() - n], [true, "notice", 2], "붐빔(529) → 다음 모델로 성공");
  n = n0();
  aiQueue.push(aiErr(529, "overloaded_error", "Overloaded"), aiErr(529, "overloaded_error", "Overloaded"), aiErr(529, "overloaded_error", "Overloaded"), aiErr(529, "overloaded_error", "Overloaded"));
  r = await read();
  assertEquals([r.d.error, n0() - n], ["busy", 4], "모두 붐빔 → busy(모델 4개까지만)");
  aiQueue.push(aiErr(404, "not_found_error", "model: x"), aiErr(404, "not_found_error", "model: y"), aiErr(404, "not_found_error", "model: z"), aiErr(404, "not_found_error", "model: w"));
  assertEquals((await read()).d.error, "ai 404", "모델 모두 없음");
  aiQueue.push(aiErr(413, "request_too_large", "Request exceeds the maximum allowed number of bytes."));
  assertEquals((await read()).d.error, "too_large", "요청이 큼");
  assertEquals(aiQueue.length, 0);
});

Deno.test("저가 모델 먼저(Haiku 5.5) · 확신 낮음 · JSON 아님 → 상위 모델로 한 번 더 · 실패하면 처음 답 · 사용량 기록", async () => {
  as("hq", 3);
  const read = () => post({ op: "desk-read", path: "desk/abcdefghijkl_a.pdf", name: "a.pdf" });
  const ai = () => calls.filter((c) => c.url === "https://api.anthropic.com/v1/messages");
  const met = () => calls.filter((c) => c.url.endsWith("/rpc/semis_logi_ai_meter")).map((c) => c.body);
  const ok = (o: unknown, usage: Record<string, number> = { input_tokens: 1200, output_tokens: 300 }) => ({ status: 200, body: { content: [{ type: "text", text: typeof o === "string" ? o : JSON.stringify(o) }], usage } });
  let a0 = ai().length, m0 = met().length;
  aiQueue.push(ok({ type: "notice", title: "회의", conf: 0.9 }, { input_tokens: 1200, output_tokens: 300, cache_creation_input_tokens: 5, cache_read_input_tokens: 7 }));
  let r = await read();
  assertEquals([r.d.ok, r.d.model, r.d.data.title], [true, "claude-haiku-5-5", "회의"], "확신 높음 → 저가 모델 답");
  assertEquals(ai().slice(a0).map((c) => c.body.model), ["claude-haiku-5-5"], "한 번만 부름");
  assertEquals(met().slice(m0), [{ p_fn: "desk-read", p_model: "claude-haiku-5-5", p_in: 1200, p_cw: 5, p_cr: 7, p_out: 300 }], "사용량(토큰 수만) 기록");
  a0 = ai().length; m0 = met().length;
  aiQueue.push(ok({ type: "notice", title: "흐림", conf: 0.3 }), ok({ type: "notice", title: "또렷", conf: 0.8 }, { input_tokens: 1500, output_tokens: 400 }));
  r = await read();
  assertEquals([r.d.model, r.d.data.title], ["claude-sonnet-5-5", "또렷"], "확신 낮음 → 상위 모델 답");
  assertEquals(ai().slice(a0).map((c) => c.body.model), ["claude-haiku-5-5", "claude-sonnet-5-5"], "같은 요청을 상위 모델로");
  assertEquals(JSON.stringify(ai()[a0].body.messages) === JSON.stringify(ai()[a0 + 1].body.messages), true, "같은 내용");
  assertEquals(met().slice(m0).map((x) => x.p_model), ["claude-haiku-5-5", "claude-sonnet-5-5"], "두 호출 모두 기록");
  aiQueue.push(ok({ type: "notice", title: "확신 없음" }), ok({ type: "notice", title: "상위", conf: 0.2 }));
  r = await read();
  assertEquals([r.d.model, r.d.data.title], ["claude-sonnet-5-5", "상위"], "상위 모델 답은 확신이 낮아도 씀(한 번만 더)");
  aiQueue.push(ok("죄송합니다. 읽을 수 없습니다."), ok({ type: "audit", title: "점검", conf: 0.7 }));
  r = await read();
  assertEquals([r.d.model, r.d.data.type], ["claude-sonnet-5-5", "audit"], "JSON 아님 → 상위 모델");
  aiQueue.push(ok({ type: "notice", title: "흐림", conf: 0.3 }), aiErr(400, "invalid_request_error", "messages.0.content.0.pdf.source: The PDF specified was not valid."));
  r = await read();
  assertEquals([r.d.ok, r.d.model, r.d.data.title], [true, "claude-haiku-5-5", "흐림"], "상위 모델 실패 → 처음 답");
  aiQueue.push(ok("..."), aiErr(400, "invalid_request_error", "x"));
  r = await read();
  assertEquals([r.d.ok, r.d.error], [false, "parse"], "둘 다 못 읽음 → parse");
  a0 = ai().length;
  aiQueue.push(aiErr(529, "overloaded_error", "Overloaded"), ok({ type: "notice", title: "붐빔 뒤", conf: 0.1 }));
  r = await read();
  assertEquals([r.d.model, r.d.data.title, ai().length - a0], ["claude-sonnet-5-5", "붐빔 뒤", 2], "저가 모델이 붐벼 상위 모델이 답하면 더 부르지 않음");
  const big = { type: "notice", title: "x".repeat(130000), conf: 0.9 };
  aiQueue.push(ok(big));
  assertEquals((await read()).d.error, "parse", "너무 큰 답은 그대로 거절");
  assertEquals(aiQueue.length, 0);
});

Deno.test("구성 서류 판독(docs-read): cases · desk 원본 · 보안 처리 대장 편집 등급 · 세 칸 true/false · 형식이 틀리면 상위 모델 → 그래도 틀리면 parse", async () => {
  const ok = (o: unknown) => ({ status: 200, body: { content: [{ type: "text", text: typeof o === "string" ? o : JSON.stringify(o) }], usage: { input_tokens: 900, output_tokens: 20 } } });
  const read = (path: string, name = "scan.pdf") => post({ op: "docs-read", path, name });
  as("manager", 2);
  assertEquals((await read("cases/abcdefghijkl_scan.pdf")).d.error, "forbidden", "manager = 보안 처리 대장 편집 아님");
  as("hq", 3);
  assertEquals((await read("docs/abcdefghijkl_scan.pdf")).d.error, "path", "다른 폴더");
  assertEquals((await read("cases/../x.pdf")).d.error, "path", "상위 이동");
  aiQueue.push(ok({ report: true, result: true, export: false }));
  let r = await read("cases/abcdefghijkl_scan.pdf");
  assertEquals([r.status, r.d.ok, JSON.stringify(r.d.docs), r.d.model], [200, true, '{"report":true,"result":true,"export":false}', "claude-haiku-5-5"]);
  const last = calls.filter((c) => c.url === "https://api.anthropic.com/v1/messages").pop()!.body as Record<string, unknown>;
  assertEquals([last.max_tokens, /수출신고필증/.test(String(last.system))], [200, true], "짧은 지침 · 짧은 답");
  assertEquals(calls.filter((c) => c.url.endsWith("/rpc/semis_logi_ai_meter")).pop()!.body.p_fn, "docs-read", "사용량 기록 이름");
  aiQueue.push(ok({ report: "yes" }), ok({ report: false, result: false, export: true }));
  r = await read("desk/abcdefghijkl_p.jpg", "p.jpg");
  assertEquals([JSON.stringify(r.d.docs), r.d.model], ['{"report":false,"result":false,"export":true}', "claude-sonnet-5-5"], "형식이 틀리면 상위 모델");
  aiQueue.push(ok("모르겠습니다"), ok({ report: 1 }));
  assertEquals((await read("cases/abcdefghijkl_scan.pdf")).d.error, "parse", "둘 다 틀리면 parse");
  assertEquals((await read("cases/abcdefghijkl_a.docx", "a.docx")).d.error, "unsupported", "PDF · 사진만");
  who = { ok: true, kind: "user", rank: 0, role: "hq", who: "s2", scoped: true, fol: { cases: [2, 3] } };
  aiQueue.push(ok({ report: false, result: false, export: false }));
  assertEquals((await read("cases/abcdefghijkl_scan.pdf")).d.ok, true, "범위 계정 — 보안 처리 대장 편집이면 됨");
  who = { ok: true, kind: "user", rank: 0, role: "hq", who: "s3", scoped: true, fol: { cases: [2, 0] } };
  assertEquals((await read("cases/abcdefghijkl_scan.pdf")).d.error, "forbidden", "열람만이면 거절");
  assertEquals(aiQueue.length, 0);
});
