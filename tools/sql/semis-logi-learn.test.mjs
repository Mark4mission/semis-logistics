// H:drive — 교육 전파 · 서명 SQL 로컬 검증 (PGlite + pgcrypto, 서버 보조 함수는 흉내)
// 실행: npm i --no-save @electric-sql/pglite && node tools/sql/semis-logi-learn.test.mjs tools/sql/semis-logi-edu.sql tools/sql/semis-logi-learn.sql
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import fs from "fs";

const EDU = fs.readFileSync(process.argv[2], "utf8");
const SQL = fs.readFileSync(process.argv[3], "utf8");
const db = new PGlite({ extensions: { pgcrypto } });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("✗", m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + " — got " + JSON.stringify(a) + " want " + JSON.stringify(b));
const one = async (q, p) => { const r = await db.query(q, p || []); return r.rows[0] ? Object.values(r.rows[0])[0] : undefined; };

await db.exec(`
  create schema extensions; create extension pgcrypto schema extensions;
  do $$ begin create role anon; exception when others then null; end $$;
  do $$ begin create role authenticated; exception when others then null; end $$;
  do $$ begin create role service_role; exception when others then null; end $$;
  create schema semis_logi_private; create schema storage;
  create table storage.objects (bucket_id text, name text, metadata jsonb);
  create table public.semis_logi_store (key text primary key, value jsonb, updated_at timestamptz default now(), updated_by text, base_at timestamptz);
  create table semis_logi_private.key_acl (key text primary key, read_rank int not null, write_rank int not null);
  create table semis_logi_private.audit (id bigserial primary key, at timestamptz not null default now(), actor text, action text not null, detail jsonb, ip text);
  create table semis_logi_private.test_ctx (account_id text, login_id text, rank int, kind text);
  create table semis_logi_private.test_env (k text primary key, v text);
  create function semis_logi_private.client_ip() returns text language sql stable as $$ select coalesce((select v from semis_logi_private.test_env where k='ip'), '1.1.1.1') $$;
  create function semis_logi_private.hdr(p_name text) returns text language sql stable as $$ select case when p_name='user-agent' then 'UA-test' end $$;
  create function semis_logi_private.ctx() returns table(token_hash text, account_id text, login_id text, name text, role text, rank int, kind text, minute_id text)
    language sql stable as $$ select 'h', account_id, login_id, login_id, 'x', rank, kind, null from semis_logi_private.test_ctx $$;
  create function semis_logi_private.pow_check(p_pow jsonb) returns text language sql volatile as $$ select case when p_pow->>'x' = 'ok' then null else 'pow' end $$;
`);
await db.exec(EDU);
await db.exec(SQL);

const setCtx = async (rank) => { await db.exec("delete from semis_logi_private.test_ctx"); if (rank != null) await db.query("insert into semis_logi_private.test_ctx values ('acc','tester',$1,'user')", [rank]); };
const setIp = async (ip) => db.query("insert into semis_logi_private.test_env values ('ip',$1) on conflict (k) do update set v=excluded.v", [ip]);
const rpc = async (fn, args) => { const ph = args.map((_, i) => "$" + (i + 1)).join(","); return one(`select public.${fn}(${ph}) as r`, args); };
const today = await one("select to_char(semis_logi_private.edu_today(), 'YYYY-MM-DD')");
const addD = async (n) => one(`select to_char(semis_logi_private.edu_today() + ${n}, 'YYYY-MM-DD')`);
const PUB = "https://mzyuzrxkdcpzxojenwat.supabase.co/storage/v1/object/public/semis-logi-files/";

const CODE = "abcdefgh2345", CODE2 = "zzzzzzzz9999", CODE3 = "yyyyyyyy8888", CODE4 = "xxxxxxxx7777";
const learn = {
  courses: [
    { id: "c1", code: CODE, state: "open", title: "11월 안전보건협의체 결과", kind: "안전", overview: "개요", host: "파트장", place: "온라인",
      start: await addD(-1), end: await addD(5), body: "## 핵심\n- 지게차 통로", minSec: 60,
      items: [{ id: "i1", type: "video", name: "v.mp4", url: PUB + "learn/aa11_v.mp4", dur: 50 }, { id: "i2", type: "image", name: "a.png", url: PUB + "learn/bb22_a.png" },
        { id: "i3", type: "image", name: "x.png", url: PUB + "docs/cc33_x.png" }],
      targets: { groups: ["안전보안파트", "AAP"], add: ["p5"], except: ["p2"] } },
    { id: "c2", code: CODE2, state: "draft", title: "준비 중", start: today, end: today },
    { id: "c3", code: CODE3, state: "open", title: "끝남", start: await addD(-10), end: await addD(-1) },
    { id: "c4", code: CODE4, state: "open", title: "예정", start: await addD(2), end: await addD(9) }
  ]
};
const people = {
  people: [
    { id: "p1", name: "김 철수", org: "에어제타", part: "안전보안파트", emp: "100001", gender: "M", title: "과장" },
    { id: "p2", name: "이영희", org: "에어제타", part: "안전보안파트", emp: "100002", gender: "F" },
    { id: "p3", name: "이영희", org: "에어제타", part: "수출파트", emp: "100003", gender: "F" },
    { id: "p4", name: "박바다", org: "에어제타", part: "안전보안파트", emp: "100004", left: "2026-01-01" },
    { id: "p5", name: "최마루", org: "에어제타", part: "수입파트", emp: "100005" },
    { id: "p6", name: "정하늘", org: "AAP", part: "", emp: "" }
  ],
  orgs: ["AAP", "프로에스콤"]
};
await db.query("insert into public.semis_logi_store(key, value) values ('learn', $1), ('roster', $2)", [JSON.stringify(learn), JSON.stringify(people)]);

/* ─ 권한표 ─ */
eq(await one("select read_rank || '/' || write_rank from semis_logi_private.key_acl where key='learn'"), "2/3", "A01 learn 2/3");
eq(await one("select read_rank || '/' || write_rank from semis_logi_private.key_acl where key='roster'"), "2/3", "A02 roster 2/3");

/* ─ 정보 ─ */
await setCtx(null);
eq((await rpc("semis_logi_learn_info", ["nope"])).error, "invalid", "I01 잘못된 코드");
eq((await rpc("semis_logi_learn_info", [CODE2])).error, "closed", "I02 준비 중(draft)");
let r = await rpc("semis_logi_learn_info", [CODE3]);
ok(r.error === "after" && r.title === "끝남", "I03 기간 지남 + 제목 " + JSON.stringify(r));
eq((await rpc("semis_logi_learn_info", [CODE4])).error, "before", "I04 시작 전");
r = await rpc("semis_logi_learn_info", [" " + CODE.toUpperCase() + " "]);
ok(r.ok && r.title === "11월 안전보건협의체 결과" && r.minSec === 60 && r.items.length === 3 && r.items[0].type === "video" && r.items[0].dur === 50, "I05 정보 " + JSON.stringify(r).slice(0, 300));
ok(!("body" in r) && !JSON.stringify(r).includes("learn/aa11") && !JSON.stringify(r).includes("100001"), "I06 본문 · 파일 경로 · 사번은 정보에 없음");
eq(r.orgs[0], "에어제타", "I07 소속 목록 첫 줄 = 에어제타");
ok(r.orgs.includes("AAP") && r.orgs.includes("프로에스콤") && r.parts.includes("안전보안파트") && r.parts.includes("수출파트"), "I08 소속 · 파트 " + JSON.stringify([r.orgs, r.parts]));
await setIp("9.9.9.9");
for (let i = 0; i < 20; i++) await rpc("semis_logi_learn_info", ["badbadbad" + String(i).padStart(3, "2")]);
eq((await rpc("semis_logi_learn_info", [CODE])).error, "limit", "I09 잘못된 코드 20회 → 제한");
await setIp("1.1.1.1");

/* ─ 표 ─ */
eq((await rpc("semis_logi_learn_ticket", [CODE, JSON.stringify({ x: "bad" })])).error, "pow", "T01 작업증명 실패");
eq((await rpc("semis_logi_learn_ticket", [CODE2, JSON.stringify({ x: "ok" })])).error, "closed", "T02 준비 중 교육 표 없음");
r = await rpc("semis_logi_learn_ticket", [CODE, JSON.stringify({ x: "ok" })]);
ok(r.ok && /^[0-9a-f]{48}$/.test(r.ticket), "T03 표 발급");
const TK = r.ticket;
const TK2 = (await rpc("semis_logi_learn_ticket", [CODE, JSON.stringify({ x: "ok" })])).ticket;
const TK4 = (await rpc("semis_logi_learn_ticket", [CODE4, JSON.stringify({ x: "ok" })]));
eq(TK4.error, "before", "T04 시작 전 교육 표 없음");

/* ─ 찾기 ─ */
eq((await rpc("semis_logi_learn_find", [CODE, "f".repeat(48), "김철수"])).error, "ticket", "F01 틀린 표");
eq((await rpc("semis_logi_learn_find", [CODE, TK, "김"])).error, "name", "F02 한 글자 거절");
r = await rpc("semis_logi_learn_find", [CODE, TK, " 김철 수 "]);
ok(r.ok && r.list.length === 1 && r.list[0].pid === "p1" && r.list[0].emp === "100001" && r.list[0].tgt === true && r.list[0].done === null, "F03 띄어쓰기 무시 · 사번 · 대상 " + JSON.stringify(r));
r = await rpc("semis_logi_learn_find", [CODE, TK, "이영희"]);
ok(r.ok && r.list.length === 2 && r.list.find(x => x.pid === "p2").tgt === false && r.list.find(x => x.pid === "p3").tgt === false, "F04 동명이인 · except · 다른 파트 " + JSON.stringify(r.list));
eq((await rpc("semis_logi_learn_find", [CODE, TK, "박바다"])).list.length, 0, "F05 퇴직자 제외");
r = await rpc("semis_logi_learn_find", [CODE, TK, "최마루"]);
ok(r.list[0].tgt === true, "F06 add = 대상");
r = await rpc("semis_logi_learn_find", [CODE, TK, "정하늘"]);
ok(r.list[0].tgt === true && r.list[0].org === "AAP", "F07 협력업체 그룹 대상");
eq((await rpc("semis_logi_learn_find", [CODE3, TK, "김철수"])).error, "after", "F08 다른(끝난) 교육 코드");

/* ─ 시작 ─ */
eq((await rpc("semis_logi_learn_start", [CODE, TK, JSON.stringify({ pid: "p4" })])).error, "person", "S01 퇴직자 시작 불가");
r = await rpc("semis_logi_learn_start", [CODE, TK, JSON.stringify({ pid: "p1" })]);
ok(r.ok && /^lr[0-9a-f]{18}$/.test(r.rid) && r.body.includes("지게차") && r.minSec === 60 && r.person.emp === "100001" && r.items.length === 3, "S02 시작 " + JSON.stringify(r).slice(0, 300));
const RID1 = r.rid;
r = await rpc("semis_logi_learn_start", [CODE, TK2, JSON.stringify({ pid: "p1" })]);
ok(r.ok && r.rid === RID1, "S03 다른 표로 이어 하기 = 같은 기록");
eq(await one("select ticket_hash = encode(extensions.digest($1,'sha256'),'hex') from semis_logi_private.learn_done where id=$2", [TK2, RID1]), true, "S04 이어 하기 표로 바뀜");
r = await rpc("semis_logi_learn_start", [CODE, TK, JSON.stringify({ pid: "p1" })]);
ok(r.ok && r.rid === RID1, "S04b 원래 표로 다시");
eq((await rpc("semis_logi_learn_start", [CODE, TK, JSON.stringify({ name: "김", org: "AAP" })])).error, "name", "S05 직접 입력 이름 짧음");
eq((await rpc("semis_logi_learn_start", [CODE, TK, JSON.stringify({ name: "홍길동", org: "" })])).error, "org", "S06 소속 없음");
eq((await rpc("semis_logi_learn_start", [CODE, TK, JSON.stringify({ name: "홍길동", org: "에어제타", emp: "" })])).error, "emp", "S07 에어제타는 사번 필수");
eq((await rpc("semis_logi_learn_start", [CODE, TK, JSON.stringify({ name: "홍길동", org: "에어제타", emp: "100001" })])).error, "emp_name", "S08 남의 사번");
r = await rpc("semis_logi_learn_start", [CODE, TK, JSON.stringify({ name: "김철수", org: "에어제타", emp: "KJ100001" })]);
ok(r.ok && r.rid === RID1 && r.person.manual === false, "S09 직접 입력이어도 사번 · 이름이 맞으면 명단 사람 " + JSON.stringify(r).slice(0, 200));
r = await rpc("semis_logi_learn_start", [CODE, TK, JSON.stringify({ name: "홍 길동", org: "프로에스콤", emp: "999" })]);
ok(r.ok && r.person.manual === true && r.person.emp === "", "S10 명단 외 협력업체(사번 버림)");
const RIDM = r.rid;
eq(await one("select pkey from semis_logi_private.learn_done where id=$1", [RIDM]), "m:프로에스콤|홍길동", "S11 명단 외 키");
r = await rpc("semis_logi_learn_start", [CODE, TK, JSON.stringify({ name: "홍길동", org: "에어제타", emp: "100777", part: "수출파트" })]);
ok(r.ok && r.person.manual && r.person.emp === "100777" && r.person.part === "수출파트", "S12 명단에 없는 에어제타 직원");

/* ─ 자료(Edge 전용) ─ */
r = await rpc("semis_logi_learn_media_ok", [CODE, TK, RID1]);
ok(r.ok && r.files.length === 2 && r.files[0].path === "learn/aa11_v.mp4" && r.files[1].i === 1, "M01 learn/ 경로만 " + JSON.stringify(r));
eq((await rpc("semis_logi_learn_media_ok", [CODE, TK2, RID1])).error, "start", "M02 다른 표");
eq((await rpc("semis_logi_learn_media_ok", [CODE2, TK, RID1])).error, "closed", "M03 준비 중 교육");

/* ─ 제출 ─ */
const SIGN = "data:image/png;base64," + "A".repeat(600);
eq((await rpc("semis_logi_learn_submit", [CODE, TK, JSON.stringify({ rid: RID1, sign: SIGN, sid: "short" })])).error, "invalid", "U01 sid 형식");
r = await rpc("semis_logi_learn_submit", [CODE, TK, JSON.stringify({ rid: RID1, sign: SIGN, sid: "sid-00000001", secs: 61 })]);
ok(r.error === "too_fast" && r.wait > 40, "U02 최소 시간 전 " + JSON.stringify(r));
await db.query("update semis_logi_private.learn_done set started_at = now() - interval '70 seconds' where id=$1", [RID1]);
eq((await rpc("semis_logi_learn_submit", [CODE, TK, JSON.stringify({ rid: RID1, sign: "data:image/png;base64,AAA", sid: "sid-00000001" })])).error, "sign", "U03 서명 너무 짧음");
eq((await rpc("semis_logi_learn_submit", [CODE, TK, JSON.stringify({ rid: RID1, sign: "data:image/svg+xml;base64," + "A".repeat(600), sid: "sid-00000001" })])).error, "sign", "U04 PNG 만");
eq((await rpc("semis_logi_learn_submit", [CODE, TK2, JSON.stringify({ rid: RID1, sign: SIGN, sid: "sid-00000001" })])).error, "start", "U05 시작한 표가 아님");
r = await rpc("semis_logi_learn_submit", [CODE, TK, JSON.stringify({ rid: RID1, sign: SIGN, sid: "sid-00000001", secs: 75 })]);
ok(r.ok && r.name === "김 철수" && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(r.at), "U06 제출 " + JSON.stringify(r));
r = await rpc("semis_logi_learn_submit", [CODE, TK, JSON.stringify({ rid: RID1, sign: SIGN, sid: "sid-00000001" })]);
ok(r.ok, "U07 같은 sid 다시 = 성공");
eq((await rpc("semis_logi_learn_submit", [CODE, TK, JSON.stringify({ rid: RID1, sign: SIGN, sid: "sid-00000002" })])).error, "done", "U08 다른 sid = 이미 이수");
r = await rpc("semis_logi_learn_start", [CODE, TK, JSON.stringify({ pid: "p1" })]);
ok(r.ok && r.done && !r.rid, "U09 이수 뒤 다시 시작 = done");
r = await rpc("semis_logi_learn_find", [CODE, TK, "김철수"]);
ok(r.list[0].done && /^\d{4}-/.test(r.list[0].done), "U10 찾기에 이수 일시");
eq((await rpc("semis_logi_learn_media_ok", [CODE, TK, RID1])).error, "start", "U11 이수 뒤 자료 서명 없음");
eq(await one("select secs from semis_logi_private.learn_done where id=$1", [RID1]), 75, "U12 학습 시간");

/* 최소 시간 0 교육 */
await db.query("update public.semis_logi_store set value = jsonb_set(value, '{courses,0,minSec}', '0') where key='learn'");
r = await rpc("semis_logi_learn_submit", [CODE, TK, JSON.stringify({ rid: RIDM, sign: SIGN, sid: "sid-00000003" })]);
ok(r.ok && r.name === "홍 길동", "U13 최소 시간 0 → 바로 제출 · 명단 외");

/* 표당 시작 수 제한 */
await db.query("update semis_logi_private.learn_tickets set starts = 20 where ticket_hash = encode(extensions.digest($1,'sha256'),'hex')", [TK2]);
eq((await rpc("semis_logi_learn_start", [CODE, TK2, JSON.stringify({ pid: "p6" })])).error, "limit", "U14 표당 시작 20명");

/* ─ 관리 ─ */
await setCtx(null);
eq((await rpc("semis_logi_learn_stats", [JSON.stringify({})])).error, "forbidden", "G01 비로그인");
await setCtx(1);
eq((await rpc("semis_logi_learn_stats", [JSON.stringify({})])).error, "forbidden", "G02 user 거절");
await setCtx(2);
r = await rpc("semis_logi_learn_stats", [JSON.stringify({ ids: ["c1"] })]);
ok(r.ok && r.rows.length === 3 && r.rows.every(x => !("sign" in x) || x.sign === true || x.sign === false), "G03 현황 3줄 · 서명 그림 없음 " + JSON.stringify(r).slice(0, 200));
ok(!JSON.stringify(r).includes("AAAA"), "G04 서명 그림 미포함");
const rowM = r.rows.find(x => x.rid === RIDM);
ok(rowM.manual && rowM.state === "ok" && rowM.org === "프로에스콤", "G05 명단 외 줄");
r = await rpc("semis_logi_learn_signs", ["c1"]);
ok(r.ok && r.signs[RID1] === SIGN && Object.keys(r.signs).length === 2, "G06 서명 그림");
eq((await rpc("semis_logi_learn_admin", [JSON.stringify({ act: "void", rid: RID1 })])).error, "forbidden", "G07 manager 무효 불가");
await setCtx(3);
eq((await rpc("semis_logi_learn_admin", [JSON.stringify({ act: "void", rid: RID1 })])).ok, true, "G08 hq 무효");
eq(await one("select state from semis_logi_private.learn_done where id=$1", [RID1]), "void", "G09 무효 상태");
r = await rpc("semis_logi_learn_start", [CODE, TK, JSON.stringify({ pid: "p1" })]);
ok(r.ok && r.rid === RID1, "G10 무효 뒤 다시 시작 가능");
eq(await one("select state from semis_logi_private.learn_done where id=$1", [RID1]), "start", "G11 다시 시작 상태");
eq((await rpc("semis_logi_learn_admin", [JSON.stringify({ act: "restore", rid: RID1 })])).ok, true, "G12 되살리기");
eq(await one("select state from semis_logi_private.learn_done where id=$1", [RID1]), "ok", "G13 서명 있으면 ok 로");
eq((await rpc("semis_logi_learn_admin", [JSON.stringify({ act: "link", rid: RIDM, pid: "p1" })])).error, "dup", "G14 이미 기록 있는 사람에 연결 불가");
eq((await rpc("semis_logi_learn_admin", [JSON.stringify({ act: "link", rid: RIDM, pid: "zz" })])).error, "person", "G15 없는 사람");
eq((await rpc("semis_logi_learn_admin", [JSON.stringify({ act: "link", rid: RIDM, pid: "p6" })])).ok, true, "G16 명단 사람으로 연결");
eq(await one("select pkey || '|' || manual::text || '|' || org from semis_logi_private.learn_done where id=$1", [RIDM]), "p:p6|false|AAP", "G17 연결 결과");
eq((await rpc("semis_logi_learn_admin", [JSON.stringify({ act: "purge", cid: "c1" })])).error, "exists", "G18 있는 교육은 정리 불가");
await db.query("insert into semis_logi_private.learn_done(id, course_id, pkey, name) values ('lrgone', 'gone', 'p:x', 'x')");
eq((await rpc("semis_logi_learn_admin", [JSON.stringify({ act: "purge", cid: "gone" })])).n, 1, "G19 지운 교육 기록 정리");
ok(await one("select count(*)::int from semis_logi_private.audit where action like 'learn_%'") >= 4, "G20 감사 기록");

/* ─ 내 교육 ─ */
await setCtx(null);
{
  const C5 = "wwwwwwww6666", C6 = "vvvvvvvv5555", C7 = "uuuuuuuu4444";
  const v = JSON.parse(await one("select value::text from public.semis_logi_store where key='learn'"));
  v.courses.push(
    { id: "c5", code: C5, state: "open", title: "12월 보안 회람", kind: "보안", start: await addD(-1), end: await addD(2), minSec: 30, targets: { groups: ["안전보안파트"], add: [], except: [] } },
    { id: "c6", code: C6, state: "open", title: "기간 없는 교육", kind: "안전", start: "", end: "", targets: { groups: [], add: ["p3"], except: [] } },
    { id: "c7", code: C7, state: "closed", title: "마감", start: await addD(-1), end: await addD(2), targets: { groups: ["안전보안파트"] } });
  await db.query("update public.semis_logi_store set value = $1 where key='learn'", [JSON.stringify(v)]);
  eq((await rpc("semis_logi_learn_mine_ticket", [JSON.stringify({ x: "bad" })])).error, "pow", "MT01 작업증명 실패");
  r = await rpc("semis_logi_learn_mine_ticket", [JSON.stringify({ x: "ok" })]);
  ok(r.ok && /^[0-9a-f]{48}$/.test(r.ticket), "MT02 내 교육 표");
  const MTK = r.ticket;
  eq(await one("select course_id from semis_logi_private.learn_tickets where ticket_hash = encode(extensions.digest($1,'sha256'),'hex')", [MTK]), "*mine", "MT03 교육 id '*mine'");
  eq((await rpc("semis_logi_learn_mine", [TK, "김철수", null])).error, "ticket", "MT04 교육 표로는 내 교육 불가");
  eq((await rpc("semis_logi_learn_find", [CODE, MTK, "김철수"])).error, "ticket", "MT05 내 교육 표로는 교육 찾기 불가");
  eq((await rpc("semis_logi_learn_start", [C5, MTK, JSON.stringify({ pid: "p1" })])).error, "ticket", "MT06 내 교육 표로는 시작 불가");

  r = await rpc("semis_logi_learn_mine", [MTK, " 김철 수 ", null]);
  ok(r.ok && r.by === "name" && r.people.length === 1 && r.people[0].pid === "p1" && r.people[0].emp === "100001", "MN01 이름(띄어쓰기 무시) " + JSON.stringify(r).slice(0, 200));
  let cs = r.people[0].courses;
  eq(cs.map(c => c.code + ":" + c.st).join(","), C5 + ":todo," + CODE + ":done", "MN02 남은 교육 먼저 · 준비 중 · 마감 · 기간 밖 제외");
  ok(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(cs[1].at) && cs[0].at === "" && cs[0].title === "12월 보안 회람" && cs[0].kind === "보안" && cs[0].minSec === 30, "MN03 이수 일시 · 제목 · 종류 " + JSON.stringify(cs));
  ok(!JSON.stringify(r).includes("body") && !JSON.stringify(r).includes("learn/aa11") && !JSON.stringify(r).includes("targets"), "MN04 본문 · 파일 · 대상 정의 없음");
  r = await rpc("semis_logi_learn_mine", [MTK, "KJ-100001", null]);
  ok(r.ok && r.by === "emp" && r.people.length === 1 && r.people[0].pid === "p1", "MN05 사번(KJ · 기호 무시)");
  r = await rpc("semis_logi_learn_mine", [MTK, "이영희", null]);
  ok(r.ok && r.people.length === 2, "MN06 동명이인 2명");
  const p2 = r.people.find(x => x.pid === "p2"), p3 = r.people.find(x => x.pid === "p3");
  eq(p2.courses.map(c => c.code + ":" + c.st).join(","), C5 + ":todo", "MN07 except 된 교육은 빠짐 · 파트 대상");
  eq(p3.courses.map(c => c.code + ":" + c.st).join(","), C6 + ":todo", "MN08 개별 추가 · 기간 없는 교육");
  r = await rpc("semis_logi_learn_mine", [MTK, "이영희", "p3"]);
  ok(r.people.length === 1 && r.people[0].pid === "p3", "MN09 기억한 본인(pid)만");
  eq((await rpc("semis_logi_learn_mine", [MTK, "이영희", "p1"])).people.length, 0, "MN10 이름과 다른 pid = 없음");
  eq((await rpc("semis_logi_learn_mine", [MTK, "박바다", null])).people.length, 0, "MN11 퇴직자 제외");
  eq((await rpc("semis_logi_learn_mine", [MTK, "김", null])).error, "name", "MN12 한 글자");
  eq((await rpc("semis_logi_learn_mine", [MTK, "12", null])).error, "emp", "MN13 짧은 사번");
  eq((await rpc("semis_logi_learn_mine", [MTK, "김철수", "p1'; drop"])).error, "name", "MN14 pid 형식");

  const tk5 = (await rpc("semis_logi_learn_ticket", [C5, JSON.stringify({ x: "ok" })])).ticket;
  ok((await rpc("semis_logi_learn_start", [C5, tk5, JSON.stringify({ pid: "p1" })])).ok, "MN15 시작");
  r = await rpc("semis_logi_learn_mine", [MTK, "김철수", "p1"]);
  eq(r.people[0].courses[0].st, "doing", "MN16 시작만 했으면 진행 중");
  ok((await rpc("semis_logi_learn_start", [C5, tk5, JSON.stringify({ name: "정하늘", org: "AAP" })])).ok === true, "MN17 협력업체 직접 입력 시작");
  await db.query("update semis_logi_private.learn_done set state='ok', done_at=now() where course_id='c5' and pkey='m:AAP|정하늘'");
  r = await rpc("semis_logi_learn_mine", [MTK, "정하늘", null]);
  ok(r.people[0].courses.some(c => c.code === C5 && c.st === "done"), "MN18 사번 없는 사람은 직접 입력 기록(소속 · 이름)도 본인 것 " + JSON.stringify(r.people[0].courses));
  await db.query("insert into semis_logi_private.learn_done(id, course_id, pkey, name, org, state, done_at) values ('lrm2', 'c5', 'm:에어제타|이영희', '이영희', '에어제타', 'ok', now())");
  r = await rpc("semis_logi_learn_mine", [MTK, "이영희", "p2"]);
  eq(r.people[0].courses.map(c => c.st).join(","), "todo", "MN19 사번 있는 직원은 같은 이름 직접 입력 기록과 섞지 않음");
  await db.query("update semis_logi_private.learn_tickets set finds = 40 where ticket_hash = encode(extensions.digest($1,'sha256'),'hex')", [MTK]);
  eq((await rpc("semis_logi_learn_mine", [MTK, "김철수", null])).error, "limit", "MN20 표당 40번");
}

/* ─ 결재 ─ */
{
  const DOC = "<!doctype html><html><body>" + "기록부".repeat(40) + "</body></html>";
  const ap = (p) => rpc("semis_logi_learn_appr", [JSON.stringify(p)]);
  await setIp("9.9.9.1");
  await setCtx(null);
  eq((await ap({ act: "list", cid: "c1" })).error, "forbidden", "AP01 로그인 없으면 목록 불가");
  await setCtx(2);
  eq(await ap({ act: "list", cid: "c1" }), { ok: true, rows: [] }, "AP02 manager 목록(빈)");
  eq((await ap({ act: "issue", cid: "c1", slot: "a", doc: DOC })).error, "forbidden", "AP03 manager 는 요청 불가");
  await setCtx(3);
  eq((await ap({ act: "issue", cid: "c1", slot: "x", doc: DOC })).error, "slot", "AP04 칸 이름");
  eq((await ap({ act: "issue", cid: "nope", slot: "a", doc: DOC })).error, "course", "AP05 없는 교육");
  eq((await ap({ act: "issue", cid: "c1", slot: "a", doc: "<p>x</p>" })).error, "doc", "AP06 기록부 HTML 아님");
  let r = await ap({ act: "issue", cid: "c1", slot: "a", name: "  최  상일 ", doc: DOC });
  ok(r.ok && /^[0-9a-f]{40}$/.test(r.token) && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(r.exp), "AP07 요청 → 링크 " + JSON.stringify(r));
  const T1 = r.token;
  eq(await one("select count(*)::int from semis_logi_private.learn_appr where token_hash = $1", [T1]), 0, "AP08 링크는 해시만 저장");
  eq(await one("select name from semis_logi_private.learn_appr where course_id='c1' and slot='a'"), "최 상일", "AP09 이름 정리");
  const nOk = await one("select count(*)::int from semis_logi_private.learn_done where course_id='c1' and state='ok'");
  eq(await one("select n from semis_logi_private.learn_appr where course_id='c1' and slot='a'"), nOk, "AP10 요청 때 이수 인원");
  await setCtx(null);
  r = await rpc("semis_logi_learn_appr_view", [T1]);
  ok(r.ok && r.state === "wait" && r.label === "승인" && r.name === "최 상일" && r.title === "11월 안전보건협의체 결과" && r.doc === DOC, "AP11 결재자 보기 " + JSON.stringify({ ...r, doc: r.doc && r.doc.length }));
  const bad0 = await one("select count(*)::int from semis_logi_private.edu_hits where ip='9.9.9.1' and kind='bad'");
  eq((await rpc("semis_logi_learn_appr_view", ["0".repeat(40)])).error, "invalid", "AP12 없는 링크");
  eq((await rpc("semis_logi_learn_appr_view", ["xyz"])).error, "invalid", "AP13 형식 틀림");
  eq(await one("select count(*)::int from semis_logi_private.edu_hits where ip='9.9.9.1' and kind='bad'"), bad0 + 2, "AP14 잘못된 시도 셈");
  eq((await rpc("semis_logi_learn_appr_sign", [T1, "data:image/jpeg;base64,AAAA"])).error, "sign", "AP15 PNG 만");
  eq((await rpc("semis_logi_learn_appr_sign", [T1, "data:image/png;base64," + "A".repeat(300001)])).error, "sign", "AP16 크기 한도");
  const SG = "data:image/png;base64,iVBORw0KGgo=";
  r = await rpc("semis_logi_learn_appr_sign", [T1, SG]);
  ok(r.ok && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(r.at), "AP17 서명 " + JSON.stringify(r));
  eq((await rpc("semis_logi_learn_appr_sign", [T1, SG])).error, "done", "AP18 두 번 못 함");
  r = await rpc("semis_logi_learn_appr_view", [T1]);
  ok(r.ok && r.state === "done" && r.signedAt && r.doc === undefined, "AP19 한 뒤에는 기록부 없이 한 때만");
  eq(await one("select count(*)::int from semis_logi_private.audit where action='learn_appr_sign'"), 1, "AP20 감사 기록");
  await setCtx(2);
  r = await ap({ act: "list", cid: "c1" });
  ok(r.ok && r.rows.length === 1 && r.rows[0].slot === "a" && r.rows[0].state === "done" && r.rows[0].sign === SG && r.rows[0].signedAt, "AP21 목록 = 서명 그림(인쇄용)");
  await setCtx(3);
  eq((await ap({ act: "issue", cid: "c1", slot: "a", doc: DOC })).error, "signed", "AP22 결재한 칸은 redo 없이 다시 요청 불가");
  r = await ap({ act: "issue", cid: "c1", slot: "a", doc: DOC, redo: true });
  ok(r.ok && r.token !== T1, "AP23 다시 받기 = 새 링크");
  eq((await rpc("semis_logi_learn_appr_view", [T1])).error, "invalid", "AP24 앞 링크는 못 씀");
  eq(await one("select state || '|' || sign from semis_logi_private.learn_appr where course_id='c1' and slot='a'"), "wait|", "AP25 다시 받으면 서명 지움");
  const T2 = r.token;
  await db.query("update semis_logi_private.learn_appr set expires_at = now() - interval '1 minute' where course_id='c1' and slot='a'");
  eq((await rpc("semis_logi_learn_appr_view", [T2])).error, "expired", "AP26 기한 지남");
  eq((await rpc("semis_logi_learn_appr_sign", [T2, SG])).error, "expired", "AP27 기한 지나면 서명 불가");
  await setCtx(2);
  ok((await ap({ act: "list", cid: "c1" })).rows[0].expired === true, "AP28 목록에 기한 지남 표시");
  await setCtx(3);
  r = await ap({ act: "issue", cid: "c1", slot: "w", name: "작성자", doc: DOC });
  eq((await ap({ act: "clear", cid: "c1", slot: "w" })).ok, true, "AP29 칸 지움");
  eq((await rpc("semis_logi_learn_appr_view", [r.token])).error, "invalid", "AP30 지운 칸 링크 못 씀");
  eq((await ap({ act: "purge", cid: "c1" })).error, "exists", "AP31 있는 교육은 정리 불가");
  await db.query("insert into semis_logi_private.learn_appr(course_id, slot, token_hash, expires_at) values ('gone', 'a', 'h-gone', now() + interval '1 day')");
  eq((await ap({ act: "purge", cid: "gone" })).n, 1, "AP32 지운 교육의 결재 정리");
  eq((await ap({ act: "zap", cid: "c1", slot: "a" })).error, "act", "AP33 없는 작업");
  await setCtx(null);
}

/* ─ 진행 초기화(v1.152) ─ */
{
  await setCtx(3);
  const L = "semis_logi_private.learn_done", ad = (p) => rpc("semis_logi_learn_admin", [JSON.stringify(p)]);
  const st = async (id) => one(`select state || '|' || (reset_at is not null)::text || '|' || reset_from from ${L} where id=$1`, [id]);
  await db.query(`insert into ${L}(id, course_id, pkey, pid, name, state, started_at, done_at, sign, sid, ticket_hash) values
    ('rsA','cR','p:a','a','가','start', now() - interval '1 hour', null, '', '', 'h'),
    ('rsB','cR','p:b','b','나','ok', now() - interval '1 hour', now(), $1, 'sid-reset-01', 'h'),
    ('rsC','cR','m:AAP|다','','다','start', now(), null, '', '', 'h'),
    ('rsD','cR','m:AAP|라','','라','void', now(), null, '', '', 'h'),
    ('rsE','cX','p:a','a','가','start', now(), null, '', '', 'h')`, [SIGN]);
  await setCtx(2);
  eq((await ad({ act: "reset", cid: "cR" })).error, "forbidden", "RS01 manager 초기화 불가");
  await setCtx(3);
  eq((await ad({ act: "reset" })).error, "none", "RS02 대상 없음(빈 값)");
  let x = await ad({ act: "reset", rid: "rsA" });
  ok(x.ok && x.n === 1 && typeof x.at === "string", "RS03 한 사람 초기화 " + JSON.stringify(x));
  eq([await st("rsA"), await st("rsC")], ["void|true|start", "start|false|"], "RS04 그 사람만");
  eq((await ad({ act: "reset", rid: "rsA" })).error, "none", "RS05 두 번 누르면 없음");
  eq((await ad({ act: "unreset", cid: "cR", at: "2020-01-01" })).error, "none", "RS06 다른 묶음은 되돌리지 않음");
  eq((await ad({ act: "unreset", cid: "cR", at: x.at })).n, 1, "RS07 되돌리기");
  eq(await st("rsA"), "start|false|", "RS08 진행 중으로 돌아옴");
  x = await ad({ act: "reset", cid: "cR" });
  eq([x.n, await st("rsA"), await st("rsB"), await st("rsC"), await st("rsD"), await st("rsE")],
    [2, "void|true|start", "ok|false|", "void|true|start", "void|false|", "start|false|"], "RS09 전체 — 진행 중만(이수 · 제외 · 다른 교육 그대로)");
  await ad({ act: "unreset", cid: "cR", at: x.at });
  x = await ad({ act: "reset", cid: "cR", all: true });
  eq([x.n, await st("rsB"), await st("rsD")], [3, "void|true|ok", "void|false|"], "RS10 전체 — 이수한 사람까지");
  const sr = (await rpc("semis_logi_learn_stats", [JSON.stringify({ ids: ["cR"] })])).rows;
  eq(sr.map(z => z.rid + ":" + z.reset).sort(), ["rsA:true", "rsB:true", "rsC:true", "rsD:false"], "RS11 현황에 초기화 표시");
  eq(await one(`select length(sign) from ${L} where id='rsB'`), SIGN.length, "RS12 서명은 표에 남음");
  await db.query(`update ${L} set state='start', reset_at=null, reset_from='' where id='rsC'`);   // 그 사이 다시 시작한 사람
  eq([(await ad({ act: "unreset", cid: "cR", at: x.at })).n, await st("rsA"), await st("rsB"), await st("rsC")], [2, "start|false|", "ok|false|", "start|false|"], "RS13 되돌리기 — 다시 시작한 사람은 그대로");
  eq(await one("select count(*)::int from semis_logi_private.audit where action in ('learn_reset','learn_unreset')"), 6, "RS14 감사 기록(성공한 것만)");
  /* 실제 시작 함수 — 초기화 뒤 다시 시작하면 시각이 새로 */
  await db.query("update public.semis_logi_store set value = jsonb_set(value, '{courses,0,state}', '\"open\"') where key='learn'");
  await db.query("update semis_logi_private.learn_tickets set starts = 0, expires_at = now() + interval '1 hour'");
  await db.query("delete from semis_logi_private.edu_hits");
  let s1 = await rpc("semis_logi_learn_start", [CODE, TK, JSON.stringify({ pid: "p5" })]);
  ok(s1.ok && s1.rid, "RS15 시작 " + JSON.stringify(s1).slice(0, 120));
  await db.query(`update ${L} set started_at = now() - interval '20 minutes' where id=$1`, [s1.rid]);
  await ad({ act: "reset", rid: s1.rid });
  eq((await rpc("semis_logi_learn_submit", [CODE, TK, JSON.stringify({ rid: s1.rid, sign: SIGN, sid: "sid-reset-02" })])).error, "start", "RS16 초기화된 기록은 제출 거절");
  const s2 = await rpc("semis_logi_learn_start", [CODE, TK, JSON.stringify({ pid: "p5" })]);
  ok(s2.ok && s2.rid === s1.rid && s2.elapsed < 5, "RS17 다시 시작 = 처음부터 " + s2.elapsed);
  eq(await st(s1.rid), "start|false|", "RS18 초기화 표시 지움");
}

/* ─ 실행 권한 ─ */
const ex = async (fn, role) => one(`select has_function_privilege('${role}', '${fn}', 'execute')`);
eq(await ex("public.semis_logi_learn_media_ok(text, text, text)", "anon"), false, "P01 media_ok 는 anon 불가");
eq(await ex("public.semis_logi_learn_media_ok(text, text, text)", "service_role"), true, "P02 media_ok 서비스 권한");
eq(await ex("public.semis_logi_learn_submit(text, text, jsonb)", "anon"), true, "P03 submit anon");
eq(await ex("public.semis_logi_learn_submit(text, text, jsonb)", "authenticated"), false, "P04 authenticated 차단");
eq(await ex("semis_logi_private.learn_limit(text, text)", "anon"), false, "P05 보조 함수 차단");
eq(await ex("public.semis_logi_learn_mine(text, text, text)", "anon"), true, "P06 내 교육 anon");
eq(await ex("public.semis_logi_learn_mine_ticket(jsonb)", "anon"), true, "P07 내 교육 표 anon");
eq(await ex("public.semis_logi_learn_mine(text, text, text)", "authenticated"), false, "P08 내 교육 authenticated 차단");
eq(await ex("semis_logi_private.learn_mine_list(jsonb)", "anon"), false, "P09 내 교육 보조 함수 차단");
eq(await ex("public.semis_logi_learn_appr_view(text)", "anon"), true, "P10 결재 보기 anon");
eq(await ex("public.semis_logi_learn_appr_sign(text, text)", "anon"), true, "P11 결재 서명 anon");
eq(await ex("public.semis_logi_learn_appr(jsonb)", "authenticated"), false, "P12 결재 관리 authenticated 차단");
eq(await ex("semis_logi_private.learn_appr_row(text, text)", "anon"), false, "P13 결재 보조 함수 차단");

console.log(`\n교육 전파 SQL: ${pass} 통과 / ${fail} 실패`);
process.exit(fail ? 1 : 0);
