// semis-logi-plan 로컬 검증 — Supabase RPC · 관리 API 는 가짜로 바꿔 끼우고 함수를 실제로 띄워 요청한다.
// 실행: deno test --node-modules-dir=none --allow-net --allow-env --allow-read tools/edge/semis-logi-plan.test.ts   (포트 8000 사용)
import { assertEquals } from "jsr:@std/assert@1";

Deno.env.set("SUPABASE_URL", "https://supa.test");
Deno.env.set("SUPABASE_ANON_KEY", "anon");
Deno.env.delete("LOGI_PLAN_TOKEN");

let who: Record<string, unknown> = { ok: true, kind: "user", rank: 4 };
let org: () => Response | Promise<Response> = () => Response.json({ id: "x", name: "비공개 이름", plan: "pro", opt_in_tags: [] });
const seen: { url: string; auth: string }[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: Request | URL | string, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("http://localhost")) return realFetch(input, init);
  if (url.endsWith("/rpc/semis_logi_file_auth")) return Response.json(who);
  seen.push({ url, auth: String(((init && init.headers) as Record<string, string>).Authorization) });
  return await org();
}) as typeof fetch;

await import("./semis-logi-plan.ts");
const TOK = "a".repeat(64);
const ask = async (tok: string | null = TOK, method = "POST") => {
  const r = await fetch("http://localhost:8000/", { method, headers: { origin: "https://hdrive.kr", ...(tok ? { "x-semis-token": tok } : {}) }, body: method === "POST" ? "{}" : undefined });
  const text = await r.text();
  return { s: r.status, text, d: JSON.parse(text), h: r.headers };
};
const opt = { sanitizeResources: false, sanitizeOps: false };

Deno.test("세션 확인 — 없음 · 형식 틀림 · 서명 세션 401, 시스템관리자 아님 403, GET 405", opt, async () => {
  Deno.env.set("LOGI_PLAN_TOKEN", "k-secret");
  assertEquals((await ask(null)).s, 401);
  assertEquals((await ask("zz")).s, 401);
  who = { ok: true, kind: "signer", rank: 4 };
  assertEquals((await ask()).s, 401);
  who = { ok: true, kind: "user", rank: 3 };
  assertEquals((await ask()).s, 403);
  who = { ok: true, kind: "user", rank: 4 };
  assertEquals((await ask(TOK, "GET")).s, 405);
  assertEquals(seen.length, 0);   // 권한이 없으면 관리 API 를 부르지 않는다
});
Deno.test("확인 키가 없으면 unset — 관리 API 를 부르지 않음", opt, async () => {
  Deno.env.delete("LOGI_PLAN_TOKEN");
  assertEquals((await ask()).d, { ok: false, error: "unset" });
  assertEquals(seen.length, 0);
});
Deno.test("요금제 이름만 돌려줌 — 바뀌면 바로 따라감 · 키와 조직 이름은 나가지 않음", opt, async () => {
  Deno.env.set("LOGI_PLAN_TOKEN", " k-secret\n");
  const a = await ask();
  assertEquals([a.s, a.d], [200, { ok: true, plan: "pro" }]);
  assertEquals(a.h.get("cache-control"), "no-store");
  assertEquals(a.h.get("access-control-allow-origin"), "https://hdrive.kr");
  assertEquals(/k-secret|비공개/.test(a.text), false);
  assertEquals(seen.at(-1)!.auth, "Bearer k-secret");
  assertEquals(seen.at(-1)!.url.startsWith("https://api.supabase.com/v1/organizations/"), true);
  org = () => Response.json({ plan: "free" });
  assertEquals((await ask()).d, { ok: true, plan: "free" });
});
Deno.test("오류 구분 — 만료 · 권한 없음 key, 429 busy, 5xx · 이상한 답 · 끊김 api", opt, async () => {
  for (const [st, want] of [[401, "key"], [403, "key"], [404, "key"], [429, "busy"], [500, "api"]] as [number, string][]) {
    org = () => new Response('{"message":"내부 설명"}', { status: st });
    const r = await ask();
    assertEquals([r.s, r.d], [200, { ok: false, error: want }]);
  }
  org = () => Response.json({ plan: "<b>x</b>" });
  assertEquals((await ask()).d, { ok: false, error: "api" });
  org = () => new Response("not json");
  assertEquals((await ask()).d, { ok: false, error: "api" });
  org = () => { throw new TypeError("network"); };
  assertEquals((await ask()).d, { ok: false, error: "api" });
});
