/* H:drive — Supabase Edge Function "semis-logi-plan"
   시스템 설정 › 저장소 관리의 한도용 — 지금 쓰는 Supabase 요금제 이름만 돌려준다.
   - 인증: 요청 헤더 x-semis-token → public.semis_logi_file_auth() — 시스템관리자(rank 4)만
   - 출력: { ok: true, plan: "free" | "pro" | "team" | "enterprise" | … } / { ok: false, error }
     error = unset(확인 키 미등록) · key(만료 · 권한 없음) · busy(요청 한도) · api(응답 없음 · 그 밖)
   - 확인 키: Edge Function 비밀값 LOGI_PLAN_TOKEN — 권한은 이 조직의 Organization settings 읽기 하나만(최장 1년이라 해마다 새로 넣는다).
     키 · 조직 이름 · Supabase 응답 본문은 돌려주지 않고 기록하지도 않는다. 아무것도 저장하지 않는다
   - 배포: Supabase MCP deploy_edge_function (verify_jwt false — 위의 세션 확인으로 대신). 이 파일이 원본. */

const SUPA = Deno.env.get("SUPABASE_URL") ?? "";
const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const API = "https://api.supabase.com/v1/organizations/";
const ORG = "ymyapakjamgndvtwrtqs";        // 조직 식별자(대시보드 주소에 나오는 값 — 키가 아님)
const ORIGINS = ["https://hdrive.kr", "https://mark4mission.github.io"];
const LOCAL_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const TIMEOUT = 8000;

type Who = { ok: boolean; kind?: string; rank?: number };
type Plan = { ok: true; plan: string } | { ok: false; error: "unset" | "key" | "busy" | "api" };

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
    return d && d.ok ? { ok: true, kind: String(d.kind), rank: Number(d.rank) || 0 } : { ok: false };
  } catch (_e) {
    return { ok: false };
  }
}

async function planOf(): Promise<Plan> {
  const key = (Deno.env.get("LOGI_PLAN_TOKEN") ?? "").trim();
  if (!key) return { ok: false, error: "unset" };
  try {
    const r = await fetch(API + ORG, { headers: { Authorization: "Bearer " + key }, signal: AbortSignal.timeout(TIMEOUT) });
    if (!r.ok) {
      await r.body?.cancel();
      return { ok: false, error: r.status === 429 ? "busy" : [401, 403, 404].includes(r.status) ? "key" : "api" };
    }
    const d = await r.json();
    const plan = String(d && d.plan || "").toLowerCase();
    return /^[a-z][a-z_-]{1,19}$/.test(plan) ? { ok: true, plan } : { ok: false, error: "api" };
  } catch (_e) {
    return { ok: false, error: "api" };
  }
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") || "";
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ ok: false, error: "method" }, 405, origin);
  const w = await whoAmI(req);
  if (!w.ok || w.kind !== "user") return json({ ok: false, error: "auth" }, 401, origin);
  if ((w.rank || 0) < 4) return json({ ok: false, error: "forbidden" }, 403, origin);
  return json(await planOf(), 200, origin);
});
