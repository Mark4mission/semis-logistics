// H:drive — 저장 용량 SQL 로컬 검증 (PGlite)
// 실행: mkdir -p /tmp/pgl && cd /tmp/pgl && npm i @electric-sql/pglite && cp <저장소>/tools/sql/semis-logi-usage.test.mjs . && node semis-logi-usage.test.mjs <저장소>/tools/sql/semis-logi-usage.sql
import { PGlite } from "@electric-sql/pglite";
import fs from "fs";

const SQL = fs.readFileSync(process.argv[2], "utf8");
const db = new PGlite();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("✗", m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + " — got " + JSON.stringify(a) + " want " + JSON.stringify(b));
const one = async (q) => { const r = await db.query(q); return r.rows[0] ? Object.values(r.rows[0])[0] : undefined; };
const rank = (n) => db.exec(`delete from semis_logi_private.t_who; ${n === null ? "" : `insert into semis_logi_private.t_who values ('a', 'a', ${n});`}`);

await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema semis_logi_private; create schema storage;
  create table semis_logi_private.t_who(account_id text, login_id text, rank int);
  create function semis_logi_private.edu_admin() returns table(account_id text, login_id text, rank int)
    language sql stable security definer set search_path = '' as $$ select * from semis_logi_private.t_who where rank >= 3 $$;
  create table storage.objects(bucket_id text, name text, metadata jsonb);
`);
await db.exec(SQL);
await db.exec(SQL);   // 다시 실행해도 같음

await rank(null);
eq(await one("select public.semis_logi_usage()"), { ok: false, error: "forbidden" }, "로그인 없음");
await rank(3);
eq(await one("select public.semis_logi_usage()"), { ok: false, error: "forbidden" }, "hq 는 못 봄");
await rank(4);
let r = await one("select public.semis_logi_usage()");
eq([r.ok, r.files], [true, {}], "파일이 없으면 빈 묶음");
ok(Number(r.db) > 1000000, "데이터베이스 전체 크기 " + r.db);
await db.exec(`insert into storage.objects values
  ('semis-logi-files', 'a', '{"size": 1000}'), ('semis-logi-files', 'b', '{"size": 500}'),
  ('semis-files', 'c', '{"size": 70}'), ('semis-files', 'd', null), (null, 'e', '{"size": 9}')`);
r = await one("select public.semis_logi_usage()");
eq(r.files, { "semis-files": { n: 2, bytes: 70 }, "semis-logi-files": { n: 2, bytes: 1500 } }, "버킷별 합 · 크기 없는 줄은 0");
eq(Object.keys(r).sort(), ["db", "files", "ok"], "이름 · 경로는 없음");

const g = (await db.query("select grantee from information_schema.routine_privileges where routine_name = 'semis_logi_usage'")).rows.map((x) => x.grantee);
eq(g.filter((x) => ["anon", "service_role", "authenticated", "PUBLIC"].includes(x)).sort(), ["anon", "service_role"], "실행 권한");

console.log(`저장 용량 SQL: ${pass} 통과 / ${fail} 실패`);
process.exit(fail ? 1 : 0);
