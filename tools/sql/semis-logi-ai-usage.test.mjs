// H:drive — AI 사용량 SQL 로컬 검증 (PGlite)
// 실행: mkdir -p /tmp/pgl && cd /tmp/pgl && npm i @electric-sql/pglite && cp <저장소>/tools/sql/semis-logi-ai-usage.test.mjs . && node semis-logi-ai-usage.test.mjs <저장소>/tools/sql/semis-logi-ai-usage.sql
import { PGlite } from "@electric-sql/pglite";
import fs from "fs";

const SQL = fs.readFileSync(process.argv[2], "utf8");
const db = new PGlite();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("✗", m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + " — got " + JSON.stringify(a) + " want " + JSON.stringify(b));
const one = async (q, p) => { const r = await db.query(q, p || []); return r.rows[0] ? Object.values(r.rows[0])[0] : undefined; };
const meter = (fn, model, a, b, c, d) => one("select public.semis_logi_ai_meter($1, $2, $3, $4, $5, $6)", [fn, model, a, b, c, d]);

await db.exec(`
  do $$ begin create role anon; exception when others then null; end $$;
  do $$ begin create role authenticated; exception when others then null; end $$;
  do $$ begin create role service_role; exception when others then null; end $$;
  create schema semis_logi_private;
  create function semis_logi_private.argo_day() returns date language sql stable as $$ select (now() at time zone 'Asia/Seoul')::date $$;
`);
await db.exec(SQL);
await db.exec(SQL);   // 다시 실행해도 같음

// 1. 기록 · 누적
eq((await meter("desk-read", "claude-haiku-5-5", 12000, 0, 0, 900)).ok, true, "기록");
await meter("desk-read", "claude-haiku-5-5", 8000, 0, 0, 600);
await meter("desk-read", "claude-sonnet-5-5", 12000, 0, 0, 1000);
await meter("argo", "claude-haiku-5-5", 3000, 9000, 0, 200);
await meter("argo", "claude-haiku-5-5", 500, 0, 9000, 150);
let r = (await db.query("select fn, model, calls, tok_in, tok_cw, tok_cr, tok_out from semis_logi_private.ai_usage order by fn, model")).rows;
eq(r.map((x) => [x.fn, x.model, x.calls, Number(x.tok_in), Number(x.tok_cw), Number(x.tok_cr), Number(x.tok_out)]), [
  ["argo", "claude-haiku-5-5", 2, 3500, 9000, 9000, 350],
  ["desk-read", "claude-haiku-5-5", 2, 20000, 0, 0, 1500],
  ["desk-read", "claude-sonnet-5-5", 1, 12000, 0, 0, 1000]
], "하루 · 기능 · 모델별 누적");
eq(String(await one("select day from semis_logi_private.ai_usage limit 1")), String(await one("select semis_logi_private.argo_day()")), "한국 날짜");

// 2. 잘못된 값 · 범위
eq((await meter("Desk;drop", "claude-haiku-5-5", 1, 0, 0, 1)).error, "invalid", "기능 이름 형식");
eq((await meter("sum", "x", 1, 0, 0, 1)).error, "invalid", "모델 이름 형식");
eq((await meter(null, null, 1, 0, 0, 1)).error, "invalid", "빈 값");
await meter("sum", "claude-haiku-5-5", -5, null, 99999999, 99999999);
r = (await db.query("select calls, tok_in, tok_cw, tok_cr, tok_out from semis_logi_private.ai_usage where fn = 'sum'")).rows[0];
eq([r.calls, Number(r.tok_in), Number(r.tok_cw), Number(r.tok_cr), Number(r.tok_out)], [1, 0, 0, 2000000, 200000], "음수 · 빈 값 0 · 상한");

// 3. 권한 — 서비스 권한만 실행, 표는 막힘
const grants = (await db.query(`select grantee from information_schema.routine_privileges where routine_name = 'semis_logi_ai_meter' order by grantee`)).rows.map((x) => x.grantee);
eq(grants.includes("anon") || grants.includes("authenticated") || grants.includes("PUBLIC"), false, "anon · authenticated 실행 불가: " + grants.join(","));
eq(grants.includes("service_role"), true, "service_role 실행");
eq(await one("select relrowsecurity from pg_class where relname = 'ai_usage'"), true, "표 RLS");
const tg = (await db.query(`select grantee from information_schema.role_table_grants where table_name = 'ai_usage' and grantee in ('anon','authenticated')`)).rows;
eq(tg.length, 0, "표 권한 없음(anon · authenticated)");

console.log(`AI 사용량 SQL: ${pass} 통과 / ${fail} 실패`);
process.exit(fail ? 1 : 0);
