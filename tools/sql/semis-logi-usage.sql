/* ═══════════════════════════════════════════════════════
   H:drive — 저장 용량 실제 사용량(시스템 설정 › 저장소 관리)
   - semis_logi_usage(): 시스템관리자만. 데이터베이스 전체 크기(변경 이력 · 서버 기록 포함)와 버킷별 파일 수 · 용량.
     파일 이름 · 경로 · 자료 내용은 돌려주지 않는다. 파일 한도는 조직 합산이라 SeMIS v2 버킷도 함께 센다.
   - 요금제는 Edge Function semis-logi-plan 이 따로 확인한다.
   - 실제 적용은 마이그레이션 semis_logi_usage. 이 파일이 원본이다.
   ═══════════════════════════════════════════════════════ */

create or replace function public.semis_logi_usage() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from semis_logi_private.edu_admin() a where a.rank >= 4) then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  return jsonb_build_object('ok', true,
    'db', pg_catalog.pg_database_size(pg_catalog.current_database()),
    'files', coalesce((select jsonb_object_agg(t.bucket_id, jsonb_build_object('n', t.n, 'bytes', t.bytes))
      from (select o.bucket_id, count(*) as n, coalesce(sum((o.metadata ->> 'size')::bigint), 0) as bytes
              from storage.objects o where o.bucket_id is not null group by o.bucket_id) t), '{}'::jsonb));
end $$;

revoke execute on function public.semis_logi_usage() from public, anon, authenticated;
grant execute on function public.semis_logi_usage() to anon, service_role;
