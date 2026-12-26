// semis-logi-argo 로컬 검증 — Supabase RPC · Claude API 는 가짜로 바꿔 끼우고 함수를 실제로 띄워 요청한다.
// 실행: deno test --allow-net --allow-env tools/edge/semis-logi-argo.test.ts   (포트 8000 사용)
import { assert, assertEquals } from "jsr:@std/assert@1";

Deno.env.set("SUPABASE_URL", "https://supa.test");
Deno.env.set("SUPABASE_ANON_KEY", "anon");
Deno.env.set("ANTHROPIC_API_KEY", "k");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "svc");
Deno.env.delete("ARGO_MODEL");

type Call = { url: string; body: Record<string, unknown>; headers: Headers };
const calls: Call[] = [];
let begin: Record<string, unknown> = { ok: true, rank: 1, role: "user", name: "시험", used: 1, limit: 200 };
let ai: (body: Record<string, unknown>) => Response = () =>
  new Response(JSON.stringify({ content: [{ type: "text", text: "안녕하세요" }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 7 } }), { status: 200 });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: Request | URL | string, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("http://localhost")) return realFetch(input, init);
  const body = init && init.body ? JSON.parse(String(init.body)) : {};
  calls.push({ url, body, headers: new Headers(init && init.headers) });
  if (url.endsWith("/rpc/semis_logi_argo_begin")) return new Response(JSON.stringify(begin), { status: 200 });
  if (url.endsWith("/rpc/semis_logi_argo_meter")) return new Response(JSON.stringify({ ok: true }), { status: 200 });
  if (url.endsWith("/rpc/semis_logi_ai_meter")) return new Response(JSON.stringify({ ok: true }), { status: 200 });
  if (url === "https://api.anthropic.com/v1/messages") return ai(body);
  return new Response("{}", { status: 404 });
}) as typeof fetch;

const M = await import("./semis-logi-argo.ts");
const TOK = "a".repeat(64);
const post = (body: unknown, tok = TOK, origin = "https://mark4mission.github.io") =>
  realFetch("http://localhost:8000/", { method: "POST", headers: { "content-type": "application/json", "x-semis-token": tok, origin }, body: JSON.stringify(body) });
const userMsg = (t: string) => ({ role: "user", content: t });
const aiCalls = () => calls.filter((c) => c.url.includes("anthropic"));

Deno.test("CORS · 토큰 없음 · 다른 출처", async () => {
  const o = await realFetch("http://localhost:8000/", { method: "OPTIONS", headers: { origin: "https://mark4mission.github.io" } });
  await o.body?.cancel();
  assertEquals(o.status, 204);
  assertEquals(o.headers.get("access-control-allow-origin"), "https://mark4mission.github.io");
  let r = await post({ messages: [userMsg("a")] }, "bad");
  assertEquals([r.status, (await r.json()).error], [401, "auth"]);
  r = await post({ messages: [userMsg("a")] }, TOK, "https://evil.example");
  assertEquals([r.status, (await r.json()).error], [403, "origin"]);
});

Deno.test("서버 판정: 협력업체 거절 · 한도 넘음 — AI 를 부르지 않는다", async () => {
  calls.length = 0;
  begin = { ok: false, error: "forbidden" };
  let r = await post({ messages: [userMsg("a")] });
  assertEquals([r.status, (await r.json()).error], [403, "forbidden"]);
  begin = { ok: false, error: "limit", used: 200, limit: 200 };
  r = await post({ messages: [userMsg("a")] });
  const d = await r.json();
  assertEquals([r.status, d.error, d.limit], [429, "limit", 200]);
  assertEquals(aiCalls().length, 0);
  assertEquals(calls[0].headers.get("x-semis-token"), TOK, "세션 토큰으로 RPC");
});

Deno.test("user: 조회 도구만 · 자료 목록은 공지만 · 시스템 캐시 · 마지막 블록 캐시 · 토큰 계량", async () => {
  calls.length = 0;
  begin = { ok: true, rank: 1, role: "user", name: "시험", used: 5, limit: 200 };
  const r = await post({ messages: [userMsg("안녕"), { role: "assistant", content: "네" }, { role: "user", content: [{ type: "text", text: "공지 알려줘", cache_control: { type: "x" } }] }] });
  const d = await r.json();
  assertEquals([r.status, d.ok, d.content[0].text, d.used, d.limit], [200, true, "안녕하세요", 5, 200]);
  const b = aiCalls()[0].body as Record<string, any>;
  assertEquals(b.model, "claude-haiku-5-5", "저가 모델 먼저");
  assertEquals(b.tools.map((t: any) => t.name).join(), "argos_find,argos_status,argos_records,attachment_read");
  assertEquals(b.tools[2].input_schema.properties.collection.enum, ["notices"]);
  assert(!("tool_choice" in b));
  assertEquals(b.system[0].cache_control.type, "ephemeral");
  assert(b.system[0].text.includes("[안내 지식]") && b.system[0].text.includes("조회 · 안내만"));
  assert(/\[지금\] \d{4}-\d{2}-\d{2}\(.\) \d{2}:\d{2} KST/.test(b.system[1].text) && b.system[1].text.includes("일반사용자"));
  const last = b.messages[2].content;
  assertEquals(last[last.length - 1].cache_control.type, "ephemeral", "마지막 블록 캐시(화면이 보낸 cache_control 은 무시)");
  const meter = calls.find((c) => c.url.endsWith("semis_logi_argo_meter"))!;
  assertEquals([meter.body.p_in, meter.body.p_out, meter.body.p_cache], [10, 5, 7]);
  const am = calls.find((c) => c.url.endsWith("semis_logi_ai_meter"))!;
  assertEquals(am.body, { p_fn: "argo", p_model: "claude-haiku-5-5", p_in: 10, p_cw: 0, p_cr: 7, p_out: 5 }, "기능 · 모델별 사용량(서비스 권한)");
  assertEquals([am.headers.get("apikey"), am.headers.get("x-semis-token")], ["svc", null], "서비스 키 · 세션 토큰 안 보냄");
});

Deno.test("hq: 쓰기 도구 · 계약 목록 · 왕복 5회째는 도구 없이 답(tool_choice none) · tool_use 는 그대로 돌려줌", async () => {
  calls.length = 0;
  begin = { ok: true, rank: 3, role: "hq", name: "파트", used: 9, limit: 200 };
  ai = () => new Response(JSON.stringify({ content: [{ type: "tool_use", id: "tu_9", name: "schedule_add", input: { items: [] } }, { type: "thinking", thinking: "x" }], stop_reason: "tool_use", usage: {} }), { status: 200 });
  const msgs: unknown[] = [userMsg("일정 등록")];
  for (let i = 0; i < 5; i++) {
    msgs.push({ role: "assistant", content: [{ type: "tool_use", id: "tu_" + i, name: "argos_status", input: { topic: "overview" } }] });
    msgs.push({ role: "user", content: [{ type: "tool_result", tool_use_id: "tu_" + i, content: "{}" }] });
  }
  const r = await post({ messages: msgs });
  const d = await r.json();
  assertEquals(d.rounds, 5);
  const b = aiCalls()[0].body as Record<string, any>;
  assert(b.tools.some((t: any) => t.name === "training_record") && b.tools.some((t: any) => t.name === "argos_catalog"));
  assert(b.tools.find((t: any) => t.name === "argos_records").input_schema.properties.collection.enum.includes("contracts"));
  assert(b.tools.some((t: any) => t.name === "task_add") && b.tools.some((t: any) => t.name === "task_delete"), "할 일 도구");
  assert(b.tools.find((t: any) => t.name === "argos_records").input_schema.properties.collection.enum.includes("tasks"), "할 일 자료");
  const fi = b.tools.find((t: any) => t.name === "file_import");
  assertEquals(fi.input_schema.properties.target.enum, ["contacts", "crisis", "us-rescreen", "flow-pdf", "flow-src", "safe-check"], "hq 대상 — 미주행 재보안검색 엑셀 · 보고 체계도 반영은 안전보안파트 이상");
  assert(fi.input_schema.properties.months.items.type === "string" && b.system[0].text.includes("미주행 재보안검색 실적 · 연락처"), "hq 도 달 고르기 · 지침");
  assert(b.tools.some((t: any) => t.name === "file_check") && b.system[0].text.includes("file_check") && b.system[0].text.includes("file_import"), "표 파일 반영 지침");
  assert(b.tools.some((t: any) => t.name === "attachment_read") && b.system[0].text.includes("attachment_read"), "앞 질문 첨부 다시 읽기");
  assertEquals(b.tool_choice, { type: "none" });
  assertEquals(d.content.map((x: any) => x.type).join(), "tool_use", "thinking 등 다른 블록은 빼고 돌려줌");
  const r2 = await post({ messages: msgs.slice(0, 3) });
  await r2.json();
  assert(!("tool_choice" in (aiCalls()[1].body as Record<string, unknown>)), "1회째는 자유");
});

Deno.test("admin: 표 파일 반영(file_import — 미주행 재보안검색 포함) · 지침 · 앞 질문 첨부로 부른 도구 이력 통과", async () => {
  calls.length = 0;
  begin = { ok: true, rank: 4, role: "admin", name: "관리자", used: 2, limit: 200 };
  ai = () => new Response(JSON.stringify({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: {} }), { status: 200 });
  const r = await post({ messages: [userMsg("11월 넣어줘\n[앞 질문 첨부 f1: a.xlsx — 내용은 다시 보내지 않음 · 도구에 f1 로 쓸 수 있음]"),
    { role: "assistant", content: [{ type: "tool_use", id: "tu_u", name: "file_import", input: { file: "f1", target: "us-rescreen", months: ["2026-11"] } }] },
    { role: "user", content: [{ type: "tool_result", tool_use_id: "tu_u", content: "{\"ok\":true}" }] }] });
  const d = await r.json();
  assertEquals([r.status, d.ok], [200, true]);
  const b = aiCalls()[0].body as Record<string, any>;
  const t = b.tools.find((x: any) => x.name === "file_import");
  assert(t && t.input_schema.required.join() === "file" && t.input_schema.properties.months.items.type === "string", "도구 정의");
  assertEquals(t.input_schema.properties.target.enum, ["contacts", "crisis", "us-rescreen", "flow-pdf", "flow-src", "safe-check"]);
  assert(b.system[0].text.includes("미주행 재보안검색 실적 · 연락처") && b.system[0].text.includes("옮겨 적지 말고 file_import"), "시스템관리자 지침");
});

Deno.test("대화 검사: 첫 말 · 순서 · 모르는 도구 · 짝 안 맞는 결과 · 첨부 수 · 첨부 형식", async () => {
  begin = { ok: true, rank: 1, role: "user", name: "시험", used: 1, limit: 200 };
  const bad = async (messages: unknown, detail: string) => {
    const r = await post({ messages });
    const d = await r.json();
    assertEquals([r.status, d.error, d.detail], [400, "bad_request", detail], detail);
  };
  await bad([{ role: "assistant", content: "x" }], "order");
  await bad([userMsg("a"), userMsg("b")], "order");
  await bad([userMsg("a"), { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "schedule_add", input: {} }] }, { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "{}" }] }], "tool_use");
  await bad([userMsg("a"), { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "argos_find", input: { query: "x" } }] }, { role: "user", content: [{ type: "tool_result", tool_use_id: "t2", content: "{}" }] }], "pairing");
  const img = { type: "image", source: { type: "base64", media_type: "image/png", data: "iVBORw0KGgo=" } };
  await bad([{ role: "user", content: Array(7).fill(img).concat([{ type: "text", text: "a" }]) }], "too_large");
  await bad([{ role: "user", content: [{ type: "image", source: { type: "url", url: "https://x" } }, { type: "text", text: "a" }] }], "media");
  await bad([{ role: "user", content: [{ type: "document", source: { type: "base64", media_type: "text/html", data: "PGgxPg==" } }] }], "media");
  await bad([{ role: "user", content: [{ type: "text", text: "  " }] }], "empty");
});

Deno.test("모델 폴백 · 사용량 많음 · 키 오류", async () => {
  calls.length = 0;
  begin = { ok: true, rank: 2, role: "manager", name: "관리", used: 1, limit: 200 };
  let n = 0;
  ai = (b) => { n++; return b.model === "claude-haiku-5-5" ? new Response("{}", { status: 404 }) : new Response(JSON.stringify({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn" }), { status: 200 }); };
  let r = await post({ messages: [userMsg("a")] });
  let d = await r.json();
  assertEquals([d.ok, d.model, n], [true, "claude-sonnet-5-5", 2], "저가 모델 없음(404) → 상위 모델");
  n = 0;
  ai = (b) => { n++; return b.model === "claude-haiku-5-5" ? new Response("{}", { status: 529 }) : new Response(JSON.stringify({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn" }), { status: 200 }); };
  r = await post({ messages: [userMsg("a")] }); d = await r.json();
  assertEquals([d.ok, d.model, n], [true, "claude-sonnet-5-5", 2], "붐빔(529) → 다음 모델");
  n = 0;
  ai = () => { n++; return new Response("{}", { status: 529 }); };
  r = await post({ messages: [userMsg("a")] }); d = await r.json();
  assertEquals([d.error, n], ["busy", 4], "모두 붐빔 → busy(모델 4개까지만)");
  ai = () => new Response("{}", { status: 401 });
  r = await post({ messages: [userMsg("a")] }); d = await r.json();
  assertEquals(d.error, "bad_key");
});

Deno.test("주간업무보고 AI 다듬기(mode weekly): 안전보안파트 이상 · 도구 없이 JSON · key 만 받음 · 형식 오류 · 입력 검사 · 계량", async () => {
  const W = { mode: "weekly", items: [{ key: "a:점검", col: "전주 실시", sec: "보안", status: "완료", title: "정기 점검", lines: ["□ (일시): 12월 1일(화)"], facts: ["□ (결과): 지적 없음"], docs: [{ name: "공문", text: "본문" }] }] };
  calls.length = 0;
  begin = { ok: true, rank: 2, role: "manager", name: "관리", used: 1, limit: 200 };
  let r = await post(W);
  assertEquals([r.status, (await r.json()).error], [403, "forbidden"], "화물팀 관리자 거절");
  assertEquals(aiCalls().length, 0);
  begin = { ok: true, rank: 3, role: "hq", name: "파트", used: 3, limit: 200 };
  ai = () => new Response(JSON.stringify({ content: [{ type: "text", text: '다듬었습니다.\n{"items":[{"key":"a:점검","title":"정기 보안점검 실시","lines":["□ (일시): 12월 1일(화)","□ (결과): 지적 사항 없음"]},{"key":"모름","title":"x","lines":[]}]}' }],
    usage: { input_tokens: 100, output_tokens: 40 } }), { status: 200 });
  r = await post(W);
  const d = await r.json();
  assertEquals([d.ok, d.items.length, d.items[0].title, d.items[0].lines[1]], [true, 1, "정기 보안점검 실시", "□ (결과): 지적 사항 없음"], "입력 key 만");
  const a = aiCalls()[0].body as Record<string, unknown>;
  assert(!("tools" in a), "도구 없음");
  assert(String(((a.system as Record<string, unknown>[])[0]).text).includes("지어내지 않"), "사실만 지침");
  assert(String(JSON.stringify(a.messages)).includes("본문"), "첨부 글 전달");
  assert(calls.some((c) => c.url.endsWith("/rpc/semis_logi_argo_meter")), "사용량 계량");
  ai = () => new Response(JSON.stringify({ content: [{ type: "text", text: "JSON 아님" }] }), { status: 200 });
  r = await post(W);
  assertEquals([r.status, (await r.json()).error], [502, "ai_format"]);
  r = await post({ mode: "weekly", items: [] });
  assertEquals([r.status, (await r.json()).error], [400, "bad_request"]);
  r = await post({ mode: "weekly", items: Array.from({ length: 13 }, (_, i) => ({ key: "k" + i })) });
  assertEquals((await r.json()).detail, "items", "12개까지");
  r = await post({ mode: "weekly", items: Array.from({ length: 12 }, (_, i) => ({ key: "k" + i, docs: [{ name: "a", text: "가".repeat(3000) }, { name: "b", text: "나".repeat(3000) }] })) });
  assertEquals([r.status, (await r.json()).error], [413, "too_large"]);
  /* 메모 그림 — 항목마다 2장 · 전체 6장 · 형식 검사, 글 JSON 뒤에 "[그림] key=…" 와 함께 그림 블록으로 */
  ai = () => new Response(JSON.stringify({ content: [{ type: "text", text: '{"items":[{"key":"a:점검","title":"정기 보안점검","lines":["□ (주요 내용): 공문: 12월 합동 점검 통보"]}]}' }], usage: { input_tokens: 10, output_tokens: 5 } }), { status: 200 });
  calls.length = 0;
  const img = { media_type: "image/jpeg", data: "/9j/" + "A".repeat(400) };
  r = await post({ mode: "weekly", items: [Object.assign({}, W.items[0], { imgs: [img, img] })] });
  assertEquals((await r.json()).items[0].lines[0], "□ (주요 내용): 공문: 12월 합동 점검 통보");
  const msg = (aiCalls()[0].body as { messages: { content: { type: string; text?: string }[] }[] }).messages[0].content;
  assertEquals(msg.map((x) => x.type).join(), "text,text,image,text,image", "글 → [그림] 표시 → 그림");
  assert(String(msg[0].text).includes('"imgs":2') && !String(msg[0].text).includes("/9j/"), "글 JSON 에는 그림 수만");
  assertEquals(msg[1].text, "[그림] key=a:점검");
  r = await post({ mode: "weekly", items: [Object.assign({}, W.items[0], { imgs: [img, img, img] })] });
  assertEquals([r.status, (await r.json()).detail], [400, "imgs"], "항목마다 2장");
  r = await post({ mode: "weekly", items: [Object.assign({}, W.items[0], { imgs: [{ media_type: "image/svg+xml", data: "PHN2Zz4=" }] })] });
  assertEquals((await r.json()).detail, "imgs", "형식 검사");
  r = await post({ mode: "weekly", items: Array.from({ length: 4 }, (_, i) => ({ key: "k" + i, imgs: [img, img] })) });
  assertEquals([r.status, (await r.json()).error], [413, "too_large"], "전체 6장까지");
  const c = M.cleanWeekly([{ key: "a", imgs: [img] }]);
  assert(typeof c !== "string" && c.imgs.length === 1 && c.items[0].imgs === 1 && !("data" in (c.items[0] as Record<string, unknown>)));
  assert(String(((aiCalls()[0].body as Record<string, unknown>).system as Record<string, unknown>[])[0].text).includes("주요 내용"), "맨 아래 요지 지침");
  /* 본부장 시각 지침 · 합치기(merge) — 같은 칸 2~6건 → 첫 항목 key 하나 */
  const sys = String(((aiCalls()[0].body as Record<string, unknown>).system as Record<string, unknown>[])[0].text);
  assert(sys.includes("본부장") && sys.includes("6하원칙") && sys.includes("[합치기]"), "본부장 · 합치기 지침");
  ai = () => new Response(JSON.stringify({ content: [{ type: "text", text: '{"items":[{"key":"m1","title":"심사 자료 · 실행 요청","lines":["□ (기한): 12월 8일(화) · 12월 11일(금)"]},{"key":"m2","title":"남는 답","lines":["x"]}]}' }], usage: { input_tokens: 10, output_tokens: 5 } }), { status: 200 });
  calls.length = 0;
  r = await post({ mode: "weekly", merge: true, items: [{ key: "m1", title: "심사 자료 요청" }, { key: "m2", title: "심사 실행 요청" }] });
  const dm = await r.json();
  assertEquals([dm.ok, dm.items.length, dm.items[0].key, dm.items[0].title], [true, 1, "m1", "심사 자료 · 실행 요청"], "합친 답 하나(첫 key)");
  assert(String(JSON.stringify((aiCalls()[0].body as Record<string, unknown>).messages)).includes('\\"merge\\":true'), "합치기 표시 전달");
  r = await post({ mode: "weekly", merge: true, items: [{ key: "m1" }] });
  assertEquals([r.status, (await r.json()).detail], [400, "merge"], "합치기는 2건부터");
  r = await post({ mode: "weekly", merge: true, items: Array.from({ length: 7 }, (_, i) => ({ key: "k" + i })) });
  assertEquals([r.status, (await r.json()).detail], [400, "merge"], "합치기는 6건까지");
});

Deno.test("주간업무보고 AI 보고서 작성(mode weekly · draft): 두 칸 후보 26개까지 · 고르기 / 합치기 / 빼기 · keep 은 빼지 못함 · 다른 칸 합치기 막음", async () => {
  begin = { ok: true, rank: 3, role: "hq", name: "파트", used: 3, limit: 200 };
  const items = [
    { key: "p1", col: "전주 실시", title: "합동 훈련 실시", in: true }, { key: "p2", col: "전주 실시", title: "합동 훈련 결과 보고", in: true },
    { key: "p3", col: "전주 실시", title: "서류 전달", in: true }, { key: "p4", col: "전주 실시", title: "계획했던 점검", in: true, keep: true },
    { key: "c5", col: "금주 계획", title: "정기 심사", in: true }, { key: "c6", col: "금주 계획", title: "기관 회의", in: false },
  ];
  const ans = { items: [
    { key: "p1", merge: ["p2", "c5", "p1", "모름"], title: "유관기관 합동 훈련", lines: ["□ (결과): 이상 없음"] },
    { key: "c5", title: "정기 심사 대응", lines: ["□ (목적): 인증 유지"] },
    { key: "p1", title: "두 번 쓴 답", lines: ["x"] },
  ], drop: [{ key: "p3", why: "단순 서류 전달" }, { key: "p4", why: "빼면 안 됨" }, { key: "p2", why: "이미 합침" }, { key: "없음", why: "x" }] };
  ai = () => new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(ans) }], usage: { input_tokens: 10, output_tokens: 5 } }), { status: 200 });
  calls.length = 0;
  let r = await post({ mode: "weekly", draft: true, items });
  const d = await r.json();
  assertEquals([d.ok, d.items.map((x: { key: string; merge: string[] }) => x.key + ":" + x.merge.join("+")), d.drop], [true, ["p1:p2", "c5:"], [{ key: "p3", why: "단순 서류 전달" }]]);
  const b = aiCalls()[0].body as { system: { text: string }[]; max_tokens: number; messages: { content: { text: string }[] }[]; tools?: unknown };
  assertEquals([b.system.length, b.max_tokens, "tools" in b], [2, 6000, false], "작성 지침은 기본 지침 뒤에");
  const sent = JSON.parse(b.messages[0].content[0].text);
  assertEquals([sent.draft, sent.items[0].in, sent.items[3].keep, sent.items[5].in], [true, true, true, false]);
  r = await post({ mode: "weekly", draft: true, items: Array.from({ length: 26 }, (_, i) => ({ key: "k" + i })) });
  assertEquals((await r.json()).error, "ai_format", "아는 key 가 없는 답");
  r = await post({ mode: "weekly", draft: true, items: Array.from({ length: 27 }, (_, i) => ({ key: "k" + i })) });
  assertEquals([r.status, (await r.json()).detail], [400, "items"], "26개까지");
  assertEquals(M.parseDraft("JSON 아님", items), null);
});
